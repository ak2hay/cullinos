library;

import 'package:shared_preferences/shared_preferences.dart';

class AppConfig {
  const AppConfig({
    required this.flavor,
    required this.apiBaseUrl,
    required this.wsBaseUrl,
    required this.appName,
    this.minBuildNumber = 0,
    this.playStoreUrl =
        'https://play.google.com/store/apps/details?id=com.cullinos.waiter',
  });

  final String flavor;
  final String apiBaseUrl;
  final String wsBaseUrl;
  final String appName;
  /// When > 0 and installed buildNumber is lower, force update dialog.
  final int minBuildNumber;
  final String playStoreUrl;

  static late AppConfig current;

  /// The build flavor's config; [current] may point at a store server instead.
  static AppConfig? _flavor;

  /// Active local store server origin (offline mode), or null for the cloud.
  static String? storeServer;

  static const _storeServerKey = 'waiter_store_server';

  /// `http(s)://host[:port]` for a typed store-server address (scheme optional,
  /// any path dropped), or null when blank or invalid.
  static String? parseStoreServer(String raw) {
    var s = raw.trim();
    if (s.isEmpty) return null;
    if (!s.contains('://')) s = 'http://$s';
    final uri = Uri.tryParse(s);
    if (uri == null ||
        (uri.scheme != 'http' && uri.scheme != 'https') ||
        uri.host.isEmpty ||
        uri.userInfo.isNotEmpty) {
      return null;
    }
    return uri.origin;
  }

  /// This config pointed at [origin], or unchanged when [origin] is null.
  AppConfig withStoreServer(String? origin) => origin == null
      ? this
      : AppConfig(
          flavor: flavor,
          apiBaseUrl: '$origin/api/v1',
          // socket.io takes the http(s) origin and upgrades to ws(s) itself.
          wsBaseUrl: origin,
          appName: appName,
          minBuildNumber: minBuildNumber,
          playStoreUrl: playStoreUrl,
        );

  /// Sets [current] from [flavor] plus any saved store server. Call before `runApp`.
  static Future<void> init(AppConfig flavor) async {
    String? saved;
    try {
      final prefs = await SharedPreferences.getInstance();
      saved = parseStoreServer(prefs.getString(_storeServerKey) ?? '');
    } catch (_) {}
    _apply(flavor, saved);
  }

  /// Saves (or clears, when null) the store server and repoints [current].
  /// Rebuild anything that captured the old base URL (e.g. `dioProvider`).
  static Future<void> setStoreServer(String? origin) async {
    _apply(_flavor ?? current, origin);
    final prefs = await SharedPreferences.getInstance();
    if (origin == null) {
      await prefs.remove(_storeServerKey);
    } else {
      await prefs.setString(_storeServerKey, origin);
    }
  }

  static void _apply(AppConfig flavor, String? origin) {
    _flavor = flavor;
    storeServer = origin;
    current = flavor.withStoreServer(origin);
  }
}
