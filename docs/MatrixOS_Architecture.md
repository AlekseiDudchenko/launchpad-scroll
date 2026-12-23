# MatrixOS — архитектура платформы для Launchpad X

**Проектная концепция · 23 декабря 2026 · Черновик для возобновления разработки (v0.1)**

## 01 / Цель и исходная точка

Превратить Novation Launchpad X в универсальную интерактивную панель: 8×8 RGB-пэдов, события нажатия и давления, дополнительные управляющие кнопки. Приложения выполняются на компьютере, а контроллер служит экраном и устройством ввода. MatrixOS — рабочее название; LaunchpadOS — альтернатива.

Уже существует отдельное веб-приложение бегущей строки с кириллицей, эмулятором и USB-MIDI. Исходный код опубликован в https://github.com/AlekseiDudchenko/launchpad-scroll (main, index.html и README.md). Физическое устройство пока не тестировалось. Новая платформа ещё не реализована.

## 02 / Слои системы

| Слой | Ответственность |
|---|---|
| Applications | Launcher, Scroll, Snake, Clock, Paint, Spectrum, Drums, Tetris |
| Application Runtime | Жизненный цикл, активное приложение, планировщик, маршрутизация событий |
| SDK / Graphics / Services | Framebuffer, шрифты, спрайты, аудио, хранение, настройки |
| Hardware Abstraction Layer | Контракты DisplayDriver и InputDriver |
| Drivers | VirtualDriver (браузер), LaunchpadXDriver (Web MIDI), будущий RemoteDriver |
| Hardware | Launchpad X по USB; виртуальный экран; в перспективе ESP32 |

## 03 / Принципы

Приложения не знают о MIDI или DOM. Runtime владеет временем, ресурсами и переключением приложений. Один кадр может зеркально выводиться на виртуальный и аппаратный дисплеи. Первый релиз — TypeScript + Vite + Web MIDI + Web Audio, без backend. Целевой браузер: Chrome/Edge на macOS; MIDI требует разрешения и подходящего безопасного контекста.

## Графика и аппаратный слой

### 04 / Framebuffer и Graphics

Логические координаты: x, y = 0…7; начало в левом верхнем углу. RGB-буфер — 192 байта; индекс пикселя y × 8 + x, смещение цвета 3 × индекс. Внутренние RGB-значения 0…255 преобразуются драйвером в формат оборудования.

```typescript
class Framebuffer {
  readonly width = 8;
  readonly height = 8;
  readonly pixels = new Uint8Array(8 * 8 * 3);
}
```

Graphics: setPixel, drawLine, drawRect, fillRect, drawCircle, drawChar, drawText, drawSprite, drawFramebuffer, clear, scroll. Предусмотреть обрезку за границами экрана. Шрифты 5×7 и расширенные глифы до 8×8: латиница, кириллица, цифры. Спрайты и шрифты не зависят от устройства.

### 05 / Драйверы и события

```typescript
interface DisplayDriver {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  render(frame: Framebuffer): void;
}
interface InputDriver {
  subscribe(listener: (event: PadEvent) => void): () => void;
}
interface PadEvent {
  type: "press" | "release" | "pressure";
  x: number; y: number; velocity: number;
  timestamp: number;
  source: "midi" | "virtual" | "keyboard";
}
```

LaunchpadXDriver: выбор MIDI-порта (не DAW), разрешение SysEx, Programmer Mode, преобразование координат в MIDI-адреса, RGB-пакеты, очистка и возврат в Live Mode при отключении. Дополнительные кнопки — отдельный тип системного события. Давление/aftertouch нормализовать с учётом доступного режима устройства.

VirtualDriver отображает кадр в браузере и преобразует мышь, касания и клавиатуру в события. Драйвер хранит последний отправленный кадр, передаёт изменившиеся пиксели и при переподключении отправляет полный кадр. Приложения не получают прямого доступа к MIDI.

### 06 / Проверки

Тесты: координаты и границы, цвета, глифы, спрайты, построение MIDI-пакетов, преобразование событий. На физическом контроллере проверить ориентацию матрицы, порты, цвет, задержку, pressure, восстановление после отключения и предел частоты кадров.

## Runtime и SDK приложений

### 07 / Контракт приложения

```typescript
interface LaunchpadApp {
  readonly id: string;
  readonly name: string;
  readonly icon: Sprite;
  onStart(context: AppContext): void;
  onUpdate(deltaTime: number): void;
  onRender(display: Graphics): void;
  onInput(event: PadEvent): void;
  onPause?(): void;
  onResume?(): void;
  onStop(): void;
}
```

AppManager регистрирует приложения и создаёт их экземпляры. При переключении прекращает доставку событий старому приложению, освобождает его подписки и аудиоресурсы, запускает новое. Ошибка приложения не должна ломать Launcher. Для v0.1 — одно активное приложение, без фоновых задач.

### 08 / Scheduler, EventBus и Launcher

Scheduler использует единый цикл, разделяя обновление состояния, отрисовку и передачу кадров. deltaTime — в секундах. Ориентиры: часы 1 Гц; Scroll 8 столбцов/с; Snake 10 обновлений/с; Spectrum 30 FPS; быстрые игры до 60 FPS в эмуляторе. Реальный предел MIDI измерить. При скрытии вкладки браузер может ограничивать частоту обновлений.

EventBus нормализует ввод и направляет его активному приложению; системные кнопки перехватываются Runtime. Launcher — специальное приложение: цветные блоки 4×2 или 2×2 на центральной матрице, выбор нажатием. Верхние/правые кнопки: HOME, BACK, PREV, NEXT, яркость, громкость и выход; точную раскладку выбрать при реализации.

### 09 / AppContext: общие сервисы

| Сервис | Назначение |
|---|---|
| AudioService | Web Audio: синтез, семплы, FFT; освобождение ресурсов |
| StorageService | Настройки, рекорды, сохранения (localStorage / IndexedDB) |
| NavigationService | Запуск приложений и возврат в Launcher |
| NotificationService | Системные сообщения и временные уведомления |
| SettingsService | Яркость, цвета, громкость и настройки устройства |
| NetworkService (позже) | Разрешённые внешние API, интеграции |

Пример Pixel Paint: onInput обновляет собственный буфер при press; onRender копирует буфер в Graphics. Выбор цвета через управляющие кнопки. Никакого прямого MIDI-кода в приложении.

## Репозиторий и план разработки

### 10 / Предлагаемая структура

```text
matrix-os/
  packages/
    core/       Runtime, AppManager, Scheduler, EventBus
    graphics/   Framebuffer, Graphics, Sprite, fonts/
    drivers/    DisplayDriver, InputDriver, VirtualDriver,
                LaunchpadXDriver
    services/   AudioService, StorageService, SettingsService
    sdk/        LaunchpadApp, AppContext
  apps/         launcher, scrolling-text, snake, tetris,
                clock, pixel-paint, spectrum, drum-machine
  web/          components/, main.ts
  tests/        docs/        .github/workflows/
  package.json               README.md
```

### 11 / Roadmap

| Версия | Результат |
|---|---|
| v0.1 Core | Извлечь framebuffer, кириллицу и MIDI из Scroll; эмулятор; аппаратный smoke test. |
| v0.2 Runtime | Lifecycle, Scheduler, EventBus, Launcher, системные кнопки. |
| v0.3 Apps | Scroll, Snake, Clock, Pixel Paint, Tetris. |
| v0.4 Audio | Секвенсор, драм-машина, спектроанализатор, синтезатор. |
| v0.5 Integrations | Локальный агент, системные метрики, CI, уведомления, умный дом. |
| v1.0 SDK | Документация, шаблоны, каталог приложений и стабильные контракты. |

### 12 / Будущее расширение и открытые решения

Локальный агент (Java 21 / Spring Boot, предварительный выбор) соединяется с веб-приложением по WebSocket/REST. Интеграции: macOS, GitHub, Azure DevOps, Docker, Home Assistant. Только разрешённые команды, аутентификация, отсутствие произвольного выполнения shell-команд. Альтернативные драйверы — ESP32 и удалённые матрицы.

Открыто: окончательное название, новый репозиторий или перенос существующего, структура npm workspaces, точная карта системных кнопок, частота MIDI и формат хранения.

**Первый шаг при возвращении: проверить Scroll на Launchpad X, затем выделить общий драйвер и графику, сохранив работу эмулятора.**
