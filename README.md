# polo-tesla-aa

## 3D model attribution

[2024 Volkswagen Polo 170 TSI](https://sketchfab.com/3d-models/2024-volkswagen-polo-170-tsi-ec0f4dfd1ca84a859725e4002e9cf120) by [Ddiaz Design](https://sketchfab.com/ddiaz-design), licensed under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). The app replaces the front and rear display plates at runtime.

## Derleme ve kontroller

Android kaynakları `android/` dizininde, web kaynakları `web/` dizinindedir. Node.js 20, Java 17, Gradle 8.7 ve Android SDK 34 ile çalışılır.

- GitHub Actions, web dosyalarını paketler, şömine videosunu dönüştürür ve `polo-kokpit-apk` çıktısını üretir.
- Web testleri için depo kökünde `node --test web/tests/*.test.mjs` çalıştır.
- Yerel Android derlemesi için `npm install`, `npm run build:android-assets` ve `gradle -p android assembleDebug` komutlarını sırayla çalıştır. APK, `android/app/build/outputs/apk/debug/` altında oluşur. GitHub Actions ile aynı şömine kodlamasını yerelde kullanmak için Gradle öncesinde workflow’daki FFmpeg adımını da çalıştır.

## Harita verileri

© [OpenStreetMap katkıcıları](https://www.openstreetmap.org/copyright). Overpass verisi alınamadığında vektör karoları [OpenFreeMap](https://openfreemap.org/) üzerinden sağlanır. © [OpenMapTiles](https://openmaptiles.org/).
