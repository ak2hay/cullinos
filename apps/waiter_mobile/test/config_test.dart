import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:cullinos_waiter/core/config.dart';

const _flavor = AppConfig(
  flavor: 'prod',
  apiBaseUrl: 'https://api.cullinos.com/api/v1',
  wsBaseUrl: 'https://api.cullinos.com',
  appName: 'Cullinos Waiter',
  minBuildNumber: 7,
);

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('parseStoreServer normalizes LAN addresses and rejects junk', () {
    expect(AppConfig.parseStoreServer(' 192.168.1.10 '), 'http://192.168.1.10');
    expect(AppConfig.parseStoreServer('http://store-pc:8080/pos/'), 'http://store-pc:8080');
    expect(AppConfig.parseStoreServer('https://store.local'), 'https://store.local');
    for (final bad in ['', '   ', 'ftp://x', 'file:///etc', 'http://', 'http://u:p@host']) {
      expect(AppConfig.parseStoreServer(bad), isNull, reason: bad);
    }
  });

  test('withStoreServer overrides only the URLs', () {
    expect(identical(_flavor.withStoreServer(null), _flavor), isTrue);
    final local = _flavor.withStoreServer('http://192.168.1.10');
    expect(local.apiBaseUrl, 'http://192.168.1.10/api/v1');
    expect(local.wsBaseUrl, 'http://192.168.1.10');
    expect(local.minBuildNumber, 7);
    expect(local.flavor, 'prod');
  });

  test('init applies a saved server; clearing restores the flavor default', () async {
    SharedPreferences.setMockInitialValues({'waiter_store_server': 'http://10.0.0.5'});
    await AppConfig.init(_flavor);
    expect(AppConfig.current.apiBaseUrl, 'http://10.0.0.5/api/v1');
    expect(AppConfig.storeServer, 'http://10.0.0.5');

    await AppConfig.setStoreServer(null);
    expect(AppConfig.current.apiBaseUrl, _flavor.apiBaseUrl);
    expect(AppConfig.current.wsBaseUrl, _flavor.wsBaseUrl);
    expect((await SharedPreferences.getInstance()).getString('waiter_store_server'), isNull);

    SharedPreferences.setMockInitialValues({});
    await AppConfig.init(_flavor);
    expect(identical(AppConfig.current, _flavor), isTrue);
  });
}
