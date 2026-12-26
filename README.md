<div align="center">

# 🚆 Помощник машиниста

**Локальное приложение для машиниста локомотива: поездки, смены, заработок и заметки — всё на устройстве, без интернета.**

[![Android](https://img.shields.io/badge/Android-APK-3DDC84?style=for-the-badge&logo=android&logoColor=white)](https://github.com/vem225/pomoshnick-mashinista/releases)
[![Веб](https://img.shields.io/badge/Веб-сайт-f2b33d?style=for-the-badge&logo=googlechrome&logoColor=black)](https://pomoshchnik-mashinista-6gkipj-preview.freebuff.site)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev)
[![Tauri](https://img.shields.io/badge/Tauri-2-24C8DB?style=for-the-badge&logo=tauri&logoColor=white)](https://tauri.app)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![License](https://img.shields.io/badge/Лицензия-MIT-green?style=for-the-badge)](LICENSE)

[Скачать APK](https://github.com/vem225/pomoshnick-mashinista/releases) · [Открыть сайт](https://pomoshchnik-mashinista-6gkipj-preview.freebuff.site) · [Что нового](https://github.com/vem225/pomoshnick-mashinista/releases)

</div>

---

## 📱 Скриншоты

<div align="center">

| Поездки | Календарь | Заметки | Настройки |
|:---:|:---:|:---:|:---:|
| ![Поездки](docs/screenshots/01-trips.png) | ![Календарь](docs/screenshots/02-calendar.png) | ![Заметки](docs/screenshots/03-notes.png) | ![Настройки](docs/screenshots/04-settings.png) |
| ![Зимние пробы тормозов](docs/screenshots/05-winter-kb.png) | | | |

</div>

## ✨ Возможности

- **Первый запуск** — при первом открытии приложение сразу предлагает заполнить «Должность» и «Заработок».
- **Поездки** — редактор по вкладкам: Начало, Приёмка, Экипажная часть, Пескоподача при приёмке, Получение документов, Поездная работа, Пескоподача при сдаче, Сдача. В «Поездной работе» → «Перегон» выбирается плечо (например, Рыбное — Бекасово) и путь (через Воскресенск или Узуново), под ним — все станции по пути с километражем от Москвы. История поездок, отмена и повтор изменений, отчёт.
- **Календарь** — смены строятся по дате явки. Маршрут вида «Рыбное — Бекасово», время смены «явка-сдача», кнопка **«Доход»** с подробной расшифровкой. Можно добавлять смены вручную в кратком режиме: явка, сдача, следование пассажиром (туда и обратно), название смены и локомотивная бригада. Заработок по часам: свыше 12 ч смены — следование пассажиром.
- **Заработок** — ставка, ночные, вредность, удлинённый участок, тяжеловесный и длинносоставный поезд. Поездные часы до 12 часов, свыше 12 — следование пассажиром. Норма часов на месяц, отклонение от нормы.
- **Заметки и инфобаза** — личные записи и справочник по РЖД: тормоза (полное, сокращённое и технологическое опробование, время стоянки после торможения), зимние пробы и регламент работы зимой, сигналы, ПТЭ, локомотив. Хранятся на устройстве.
- **Оформление** — тёмная и светлая темы, 8 акцентных цветов, размер шрифта, шрифты Geist, системный, Times New Roman, Arial.
- **Резервная копия в Google Диск** — сохранение всех данных в скрытую папку приложения и перенос на другое устройство.
- **Обновления** — приложение проверяет релизы на GitHub и показывает уведомление о новой версии.
- **Без интернета** — данные лежат только на устройстве, в `localStorage`. Сеть нужна только для Google Диска и проверки обновлений.

## 📥 Установка

### Android

1. Откройте [релизы](https://github.com/vem225/pomoshnick-mashinista/releases) и скачайте APK последней версии.
2. Разрешите установку из неизвестных источников, если Android попросит.
3. Установите файл. Обновления ставятся поверх старой версии, данные сохраняются.

> Сейчас выходят **бета-версии**. Текущая — `v0.2.7-beta.1`.
>
> APK подписан постоянным ключом и собран в релизной сборке (не debug). Обновления ставятся поверх старой версии.

### Сайт

Откройте [pomoshchnik-mashinista-6gkipj-preview.freebuff.site](https://pomoshchnik-mashinista-6gkipj-preview.freebuff.site) в браузере. Работает на телефоне и компьютере.

### Один файл

`standalone/pomoshnik-mashinista.html` — вся программа в одном HTML-файле: стили, шрифты и код внутри. Открывается без сервера и интернета (вход в Google Диск в нём не работает).

## 🛠 Разработка

```bash
npm ci
npm run dev        # сайт для разработки: http://localhost:3000
npm run build      # сборка сайта в dist/
npm run tauri dev  # приложение Tauri
npm run android -- --debug --target aarch64 --apk   # APK
```

Для сборки APK нужны JDK 17+, Android SDK и NDK, Rust с целями Android.

### Стек

| Слой | Технологии |
|---|---|
| Интерфейс | React 19, TypeScript 5, Vite 7 |
| Приложение Android | Tauri 2, Rust |
| Шрифт | Geist (локально, без сети) |
| Хранение | localStorage (`pm:`), экспорт в Google Диск |

### Структура

```
src/                исходники интерфейса
  screens/          экраны: поездки, календарь, заметки, настройки
  components/       компоненты: облачная копия, поля, иконки
  lib/              логика: поездки, заработок, облако, обновления, хранилище
src-tauri/          оболочка Tauri и вход в Google через браузер на Android
site/               воркер для публикации сайта
standalone/         сборка одним HTML-файлом
docs/screenshots/   скриншоты для README
```

## ☁️ Резервная копия в Google Диск

В «Настройках» → «Резервная копия (Google Диск)» вставьте ID клиента Google OAuth:

- для сайта — клиент типа **«Веб-приложение»**, адрес сайта добавить в «Authorized JavaScript origins»;
- для APK — клиент типа **«Приложение для компьютера»**.

Копия сохраняется в скрытую папку приложения на вашем Диске (`pomoshnik-mashinista-backup.json`). Восстановление спрашивает подтверждение и заменяет данные на устройстве.

## 🔄 Обновления

При открытии приложение смотрит релизы на GitHub и показывает плашку, если версия новее. Проверку можно выключить в «Настройках» → «Обновления».

Чтобы выпустить новую версию:

1. Поднять версию в `package.json` и `src-tauri/tauri.conf.json`.
2. Собрать APK.
3. Создать релиз с тегом `vX.Y.Z` и прикрепить APK. Для беты — тег вида `vX.Y.Z-beta.1` и галочка «Pre-release».

## 📄 Лицензия

[MIT](LICENSE)
