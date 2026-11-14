#!/usr/bin/env python3
"""Fix broken nginx SSL on fresh VM: HTTP-only configs → certbot → reload."""
from __future__ import annotations

import os
import sys
import time

import paramiko

HOST = os.environ.get("DEPLOY_HOST", "103.216.169.172")
USER = os.environ.get("DEPLOY_USER", "root")
PASSWORD = os.environ.get("DEPLOY_PASSWORD", "")

FRONTEND_HTTP = r"""# Temporary HTTP-only frontends (pre-certbot)
limit_req_zone $binary_remote_addr zone=cullinos_web:10m rate=10r/s;
limit_req_zone $binary_remote_addr zone=cullinos_contact:10m rate=1r/s;

map $host $cullinos_spa_root {
    admin.cullinos.com      /var/www/cullinos/admin;
    manage.cullinos.com     /var/www/cullinos/management;
    platform.cullinos.com   /var/www/cullinos/super-admin;
    app.cullinos.com        /var/www/cullinos/app-ops;
    guest.cullinos.com      /var/www/cullinos/guest-landing;
    order.cullinos.com      /var/www/cullinos/guest-landing;
    waiter.cullinos.com     /var/www/cullinos/waiter-landing;
    pos.cullinos.com        /var/www/cullinos/pos;
    kds.cullinos.com        /var/www/cullinos/kds;
    kiosk.cullinos.com      /var/www/cullinos/kiosk;
    support.cullinos.com    /var/www/cullinos/support;
    default                 "";
}

server {
    listen 80;
    server_name admin.cullinos.com manage.cullinos.com platform.cullinos.com app.cullinos.com
                order.cullinos.com waiter.cullinos.com pos.cullinos.com kds.cullinos.com
                kiosk.cullinos.com guest.cullinos.com support.cullinos.com;

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    location / {
        if ($cullinos_spa_root = "") { return 404; }
        root $cullinos_spa_root;
        try_files $uri $uri/ /index.html;
    }
}

upstream cullinos_web {
    server 127.0.0.1:5180;
    keepalive 8;
}

server {
    listen 80;
    server_name www.cullinos.com;
    location /.well-known/acme-challenge/ { root /var/www/certbot; }
    location / { return 301 http://cullinos.com$request_uri; }
}

server {
    listen 80;
    server_name cullinos.com;
    location /.well-known/acme-challenge/ { root /var/www/certbot; }
    location / {
        proxy_pass http://cullinos_web;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
"""

API_HTTP = r"""server {
    listen 80 default_server;
    server_name api.cullinos.com _;

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 86400;
    }
}
"""


def run(ssh: paramiko.SSHClient, cmd: str, timeout: int = 600) -> tuple[int, str, str]:
    print(f"$ {cmd[:220]}", flush=True)
    _, stdout, stderr = ssh.exec_command(cmd, timeout=timeout)
    out = stdout.read().decode("utf-8", errors="replace")
    err = stderr.read().decode("utf-8", errors="replace")
    code = stdout.channel.recv_exit_status()
    if out.strip():
        print(out[-3000:], flush=True)
    if err.strip() and code != 0:
        print("STDERR:", err[-1500:], flush=True)
    return code, out, err


def main() -> int:
    if not PASSWORD:
        print("Set DEPLOY_PASSWORD", file=sys.stderr)
        return 1

    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    ssh.connect(HOST, username=USER, password=PASSWORD, timeout=30, banner_timeout=60)
    t = ssh.get_transport()
    if t:
        t.set_keepalive(30)

    sftp = ssh.open_sftp()
    run(ssh, "mkdir -p /var/www/certbot /etc/nginx/sites-available /etc/nginx/sites-enabled")
    with sftp.file("/etc/nginx/sites-available/cullinos-frontends.conf", "w") as f:
        f.write(FRONTEND_HTTP)
    with sftp.file("/etc/nginx/sites-available/cullinos-api.conf", "w") as f:
        f.write(API_HTTP)
    sftp.close()

    code, _, _ = run(
        ssh,
        "rm -f /etc/nginx/sites-enabled/default "
        "&& ln -sf /etc/nginx/sites-available/cullinos-api.conf /etc/nginx/sites-enabled/cullinos-api.conf "
        "&& ln -sf /etc/nginx/sites-available/cullinos-frontends.conf /etc/nginx/sites-enabled/cullinos-frontends.conf "
        "&& nginx -t && systemctl restart nginx",
    )
    if code != 0:
        ssh.close()
        return code

    run(
        ssh,
        "export DEBIAN_FRONTEND=noninteractive && "
        "apt-get install -y -qq certbot python3-certbot-nginx",
        timeout=300,
    )

    # Cloudflare may proxy HTTPS; HTTP-01 needs port 80 through to origin.
    frontends = (
        "admin.cullinos.com manage.cullinos.com platform.cullinos.com guest.cullinos.com "
        "waiter.cullinos.com pos.cullinos.com kds.cullinos.com kiosk.cullinos.com "
        "cullinos.com www.cullinos.com support.cullinos.com app.cullinos.com"
    )
    domains = " ".join(f"-d {d}" for d in frontends.split())
    run(
        ssh,
        "certbot --nginx --non-interactive --agree-tos --register-unsafely-without-email "
        f"--redirect {domains} || true",
        timeout=900,
    )
    run(
        ssh,
        "certbot --nginx --non-interactive --agree-tos --register-unsafely-without-email "
        "--redirect -d api.cullinos.com || true",
        timeout=300,
    )
    run(ssh, "nginx -t && systemctl reload nginx || systemctl restart nginx")
    run(ssh, "ls /etc/letsencrypt/live 2>/dev/null || echo no_certs")
    run(ssh, "test -f /etc/letsencrypt/options-ssl-nginx.conf && echo ssl_opts_ok || echo ssl_opts_missing")
    run(ssh, "curl -sf http://127.0.0.1:3000/api/v1/health || true")
    time.sleep(2)
    run(ssh, "curl -skI https://127.0.0.1/api/v1/health -H 'Host: api.cullinos.com' 2>&1 | head -12 || true")

    ssh.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
