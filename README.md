# BP Diary

A free blood pressure diary for Android and iPhone. No ads, no account. Your readings stay on your device.

**[Android: download the app (APK)](https://github.com/VENTURERIDERUA/bp-diary/releases/latest/download/bp-diary.apk)** · **[iPhone and iPad: open in Safari](https://ventureriderua.github.io/bp-diary/app/)** · [Українською](#українською)

![Tablet: entry and charts](docs/tablet.png)

<img src="docs/phone-entry.png" width="240" alt="Phone: new reading, in Spanish"> <img src="docs/phone-chart.png" width="240" alt="Phone: charts in dark mode, in Ukrainian"> <img src="docs/phone-report.png" width="240" alt="Phone: report, in Chinese">

- Systolic, diastolic and pulse on a large keypad; date and time are added automatically
- Circumstances (after waking up, before medication, after running) and your own notes
- Colours follow the WHO/ISH categories; readings after exertion do not distort the average
- Marks a resting pulse outside 50–100 (you can change the limits) and suggests measuring again if it is very fast or very slow
- Height, weight and body mass index
- A report for 7, 30 or 90 days, the whole period, or dates picked in a calendar
- The report comes in one or two languages, for example yours and your doctor's: share it as PDF, print it, or export CSV
- Backup copy to a file; light and dark theme

**Languages:** English, Español, Français, Deutsch, Italiano, Português, Polski, Română, Українська, Русский, Türkçe, العربية, हिन्दी, Bahasa Indonesia, 中文, 日本語, 한국어. The app takes the language of the device; you can change it in Settings. The translations were made with AI and have not been checked by native speakers. If you see a mistake, please [open an issue](https://github.com/VENTURERIDERUA/bp-diary/issues).

## Install on Android

1. Open the download link on your phone or tablet.
2. Open the downloaded file. Android will ask you to allow installation from your browser; allow it.
3. If Google Play Protect shows a warning, that is because the app is not from Google Play. You can compare the file with the SHA-256 sum that GitHub shows next to it on the [release page](https://github.com/VENTURERIDERUA/bp-diary/releases/latest).

To update, install the new version over the old one. Do not uninstall the old one first, or your readings will be lost.

**Requires** Android 5.0 or newer, any processor, and Android System WebView 61 or newer. If the WebView is too old, the app asks you to update it.

## Install on iPhone or iPad

1. Open [ventureriderua.github.io/bp-diary/app](https://ventureriderua.github.io/bp-diary/app/) in Safari. Links opened inside other apps, such as LinkedIn, may not offer step 2.
2. Tap Share (a square with an arrow), then “Add to Home Screen”.
3. Always open the diary from its icon. It then works without internet and updates itself.

The iPhone version is a web app, so it is not in the App Store. The diary belongs to the icon: if you delete the icon or clear the Safari data, your readings are lost. Save a backup copy regularly in Settings.

**Requires** iOS or iPadOS 15.4 or newer. So far it has been tested only in a browser that imitates an iPhone; please [report](https://github.com/VENTURERIDERUA/bp-diary/issues) anything that looks wrong.

To move the diary between Android and iPhone, save a backup copy on one device and restore it on the other. There is no automatic sync.

## Not a medical device

This is a personal diary. It makes no diagnosis and does not replace a doctor. If you feel unwell, do not rely on the app: contact a doctor or your local emergency number.

## Privacy

Readings stay on the device until you share or save them.

- **Android:** the app requests no permissions, internet included, so it cannot send anything by itself.
- **iPhone:** the app files come from GitHub Pages, so GitHub sees the usual technical data of a page visit, such as the IP address. The page's security policy does not let its code connect to any server, so it does not send your readings.

## Build and test

`build.sh` builds the APK without Android Studio or Gradle; the comments at its top list the packages. Tests:

```
node --test test/core.test.js
node test/ui.test.js                     # needs Playwright
./web.sh && node test/web.test.js        # iPhone version, needs Playwright
cd test/native && mvn test               # needs JDK 8
```

`web.sh` builds the iPhone version from the same files into `docs/app`, which GitHub Pages serves. Its own texts are in `web/strings.js`.

Texts are in `app/assets/i18n`, one file per language. After changing them, run `node tools/strings.js`.

## License

[MIT](LICENSE). The Golos Text font: [SIL OFL 1.1](app/assets/fonts/OFL.txt). jsPDF: [MIT](app/assets/lib/jspdf-LICENSE.txt).

---

## Українською

Безкоштовний щоденник тиску для Android та iPhone. Без реклами й реєстрації, виміри залишаються на вашому пристрої.

**[Android: завантажити застосунок (APK)](https://github.com/VENTURERIDERUA/bp-diary/releases/latest/download/bp-diary.apk)** · **[iPhone та iPad: відкрити в Safari](https://ventureriderua.github.io/bp-diary/app/)**

- Тиск і пульс на великій клавіатурі, дата й час ставляться самі
- Обставини (після пробудження, до ліків, після бігу) і власні примітки
- Кольори за категоріями ВООЗ/МТГ; виміри після навантаження не псують середнє
- Виділяє пульс у спокої поза межами 50–100 (межі можна змінити) і радить переміряти, якщо він дуже швидкий або повільний
- Зріст, вага та індекс маси тіла
- Звіт за 7, 30, 90 днів, увесь період або дати з календаря, однією або двома мовами: PDF у месенджер чи пошту, друк, CSV
- Резервна копія у файл, світлий і темний вигляд, 17 мов

**Як установити на Android.** Відкрийте посилання на телефоні чи планшеті, потім відкрийте завантажений файл і дозвольте встановлення з браузера. Попередження Play Protect з'являється тому, що застосунок не з Google Play. Нову версію ставте поверх старої: якщо стару видалити, виміри зникнуть.

**Як установити на iPhone.** Відкрийте посилання саме в Safari, натисніть «Поділитися», потім «На початковий екран», і завжди відкривайте щоденник з іконки. Далі він працює без інтернету. Якщо видалити іконку або очистити дані Safari, виміри зникнуть, тому регулярно зберігайте резервну копію.

**Потрібно:** Android 5.0 або новіший і Android System WebView 61 або новіший; iOS 15.4 або новіша.

**Це не медичний виріб.** Застосунок не ставить діагнозів і не замінює лікаря. Якщо вам зле, телефонуйте лікарю або до служби екстреної допомоги.
