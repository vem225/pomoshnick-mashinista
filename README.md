<div align="center">

<img src="public/logo-120.png" width="96" alt="Помощник машиниста">

# Помощник машиниста

**Поездки, смены, заработок и заметки для локомотивной бригады.**
**Всё хранится на устройстве и работает без интернета.**

[![Android](https://img.shields.io/badge/Android-APK-3DDC84?style=for-the-badge&logo=android&logoColor=white)](https://github.com/vem225/pomoshnick-mashinista/releases/latest)
[![Веб-версия](https://img.shields.io/badge/Открыть-в%20браузере-f2b33d?style=for-the-badge&logo=googlechrome&logoColor=black)](https://pomoshchnik-mashinista-6gkipj-preview.freebuff.site/app)
[![Версия](https://img.shields.io/badge/версия-1.0.0-2ea44f?style=for-the-badge)](https://github.com/vem225/pomoshnick-mashinista/releases)
[![Лицензия](https://img.shields.io/badge/лицензия-MIT-green?style=for-the-badge)](LICENSE)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev)
[![Tauri](https://img.shields.io/badge/Tauri-2-24C8DB?style=for-the-badge&logo=tauri&logoColor=white)](https://tauri.app)

[Скачать APK](https://github.com/vem225/pomoshnick-mashinista/releases/latest) · [Открыть в браузере](https://pomoshchnik-mashinista-6gkipj-preview.freebuff.site/app) · [Что нового](CHANGELOG.md)

</div>

---

## Скриншоты

| Поездки | Редактор поездки |
|:---:|:---:|
| ![Поездки](docs/screenshots/01-trips.png) | ![Редактор поездки](docs/screenshots/02-trip-editor.png) |
| ![Календарь](docs/screenshots/03-calendar.png) | ![Смена и расчёт дохода](docs/screenshots/04-calendar-day.png) |

| Статистика | Заметки |
|:---:|:---:|
| ![Статистика](docs/screenshots/05-stats.png) | ![Заметки](docs/screenshots/06-notes.png) |
| ![Инфобаза](docs/screenshots/07-infobase.png) | ![Настройки](docs/screenshots/08-settings.png) |

## Возможности

- **Поездки** — пошаговый редактор: начало, приёмка, экипажная часть, пескоподача, документы, поездная работа, сдача. Отмена и повтор действий, история поездок, полный отчёт по поездке.
- **Нормы ПЗВ ТЧЭ-38** — расчёт времени приёмки и сдачи по сценарию, станции и числу секций. Сценарии сгруппированы по станциям. На станционных путях приёмка и сдача занимают 8 минут.
- **Календарь смен** — смены по дате явки из поездок и вручную. Отработанные часы, норма, отклонение, аванс и зарплата за месяц.
- **Заработок** — ставка, ночные, вредность, удлинённый участок обслуживания, тяжеловесный и длинносоставный поезд. Поездные часы и следование пассажиром.
- **Статистика** — смены, поездки, часы, средняя и самая длинная смена, доля поездной работы, доход.
- **Заметки и инфобаза** — личные записи и справочник: тормоза, зимние условия, сигналы, ПТЭ, локомотив, ситуации, словарь.
- **Облако** — резервная копия в скрытую папку приложения на Google Диске. Вход через Google в настройках.
- **Обновления** — приложение проверяет новые релизы на GitHub и показывает плашку со ссылкой на APK.
- **Оформление** — тёмная и светлая темы, акцентные цвета, размер и выбор шрифта.

## Установка

### Android

1. Скачайте APK из [последнего релиза](https://github.com/vem225/pomoshnick-mashinista/releases/latest).
2. Разрешите установку из неизвестных источников, если Android попросит.
3. Установите файл. Новая версия ставится поверх старой, данные сохраняются.

### В браузере

Откройте [pomoshchnik-mashinista-6gkipj-preview.freebuff.site/app](https://pomoshchnik-mashinista-6gkipj-preview.freebuff.site/app). Работает на телефоне и компьютере.

### Одним файлом

`standalone/pomoshnik-mashinista.html` — вся программа в одном HTML-файле: стили, шрифты и код внутри. Открывается без сервера и интернета. Вход в Google Диск в нём не работает.

## Разработка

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
| Хранение | `localStorage` (`pm:`), экспорт в Google Диск |

### Структура

```
src/
  screens/      экраны: поездки, календарь, статистика, заметки, настройки
  components/   компоненты: облачная копия, поля, иконки
  lib/          логика: поездки, нормы, заработок, облако, обновления
site/           сайт: вход через Google, раздача обновлений
standalone/     сборка одним HTML-файлом
docs/screenshots/  скриншоты для README
```

## Облако

В «Настройках» → «Облако (Google Диск)» нажмите **«Войти через Google»**. Ключи приложения уже на сайте, вводить ничего не нужно.

- Копия данных лежит в скрытой папке приложения (`pomoshnik-mashinista-backup.json`).
- Изменения уходят в облако через пару секунд после правки.
- На новом устройстве войдите тем же аккаунтом — копия загрузится сама.
- Если данные меняли на двух устройствах, приложение спросит, что оставить.
- Автосохранение можно выключить, тогда работают кнопки «Сохранить сейчас» и «Загрузить из облака».

Вход идёт через сайт приложения (`/oauth/start`, `/oauth/callback`, `/oauth/poll`, `/oauth/refresh`). ID клиента и секрет Google лежат в переменных сайта `GOOGLE_CLIENT_ID` и `GOOGLE_CLIENT_SECRET`.

## Как выходят обновления

1. Поднять версию в `package.json`, `src-tauri/tauri.conf.json` и `src-tauri/Cargo.toml`.
2. Собрать APK.
3. Создать релиз с тегом `vX.Y.Z` и прикрепить APK.
4. Положить APK и `latest.json` в `dist/update/` и опубликовать сайт.

Так кнопка «Скачать» в приложении отдаёт APK напрямую, без GitHub. Если GitHub не ответил, приложение узнаёт версию через сайт.

## Лицензия

[MIT](LICENSE) © Вадим (vem225)
