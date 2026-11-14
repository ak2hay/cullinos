#!/usr/bin/env python3
"""Run a remote command on the new Cullinos VM. Usage: _migrate_ssh.py <cmd...>"""
from __future__ import annotations

import os
import sys

import paramiko

HOST = os.environ.get("DEPLOY_HOST", "103.216.169.172")
USER = os.environ.get("DEPLOY_USER", "root")
PASSWORD = os.environ.get("DEPLOY_PASSWORD", "")


def main() -> int:
    if not PASSWORD:
        print("Set DEPLOY_PASSWORD", file=sys.stderr)
        return 1
    if len(sys.argv) < 2:
        print("Usage: _migrate_ssh.py <remote command>", file=sys.stderr)
        return 1
    cmd = " ".join(sys.argv[1:])
    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    ssh.connect(HOST, username=USER, password=PASSWORD, timeout=30, banner_timeout=60)
    transport = ssh.get_transport()
    if transport:
        transport.set_keepalive(30)
    print(f"$ {cmd[:240]}", flush=True)
    _, stdout, stderr = ssh.exec_command(cmd, timeout=1800)
    out = stdout.read().decode("utf-8", errors="replace")
    err = stderr.read().decode("utf-8", errors="replace")
    code = stdout.channel.recv_exit_status()
    if out:
        sys.stdout.buffer.write(out.encode("utf-8", errors="replace"))
        sys.stdout.buffer.flush()
    if err and code != 0:
        sys.stderr.buffer.write(err.encode("utf-8", errors="replace"))
        sys.stderr.flush()
    ssh.close()
    return code


if __name__ == "__main__":
    raise SystemExit(main())
