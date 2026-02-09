# 4. Backend (.NET 10) — дизайн

## 4.1. Структура solution/projects

### Основные проекты

- `src/DbLoading.Server` — ASP.NET Core host (Controllers, DI, SignalR)
- `src/DbLoading.Application` — use‑cases, оркестрация запусков, планировщик по lanes
- `src/DbLoading.Domain` — модели, статусы, события, observer контракты
- `src/DbLoading.Infrastructure` — файловая система, stream (заглушка), адаптеры

### Выделенные библиотеки (для переиспользования в других проектах)

- `src/DbLoading.Database` — абстракция подключения к БД с минимальными зависимостями:
  - `IDbConnection` — интерфейс с методами `ConnectAsync()`, `ExecuteAsync(sql)`
  - `IDbConnectionFactory` — фабрика подключений
  - `DbConnectionException` — исключение подключения
  
- `src/DbLoading.Database.Mock` — mock реализация для разработки/тестирования:
  - `MockDbConnection` / `MockDbConnectionFactory`
  - Extension method `AddMockDatabase()` для DI

## 4.2. Модель выполнения: Run → Lanes → Scripts → Variants

### Run

Run — атомарный "сеанс" выгрузки:

- `runId` (GUID)
- контекст из конфига (login, db, manager, stream)
- snapshot выбора: какие группы/скрипты включены, режимы (Default/Custom)
- список задач (по вариантам)
- агрегированные статусы по Script/Group/Run

### Execution lanes (N потоков SQL)

- `executionLaneCount` задаётся конфигом.
- Для каждого Script задан `executionLane` (0..N-1).
- Внутри lane задачи выполняются **строго последовательно**.
- Lanes работают параллельно между собой.

## 4.3. Подключение к БД (DbLoading.Database)

### Контракт (выделенная библиотека)

Интерфейсы из `DbLoading.Database`:

```csharp
public interface IDbConnection : IAsyncDisposable
{
    bool IsConnected { get; }
    Task ConnectAsync(CancellationToken cancellationToken = default);
    IAsyncEnumerable<string> ExecuteAsync(string sql, CancellationToken cancellationToken = default);
}

public interface IDbConnectionFactory
{
    Task<IDbConnection> CreateAsync(
        string server, string database, string uid, string pwd,
        CancellationToken cancellationToken = default);
}
```

### Mock реализация (DbLoading.Database.Mock)

Для разработки без реальной БД:

```csharp
builder.Services.AddMockDatabase();
```

### Учётные данные

Единые учётные данные задаются в `config/app.json` в секции `credentials`:

```json
{
  "credentials": {
    "dbUsername": "user",
    "dbPassword": "password",
    "databaseId": "db-prod",
    "managerId": "m1",
    "streamId": "s1"
  }
}
```

Backend использует их для формирования `UserContext` при запуске run.

### Устаревшие интерфейсы (deprecated)

Интерфейсы `IDb2Session`/`IDb2SessionFactory` помечены как `[Obsolete]`. Новый код должен использовать `IDbConnection`/`IDbConnectionFactory`. Старые заглушки (`Db2SessionFactoryStub`, `Db2SessionStub`) удалены — их функциональность полностью покрывается `DbConnectionFactoryAdapter` и `DbConnectionSessionAdapter` из `DbLoading.Application.Db2`.

## 4.4. Модификация SQL (замена SELECT "LineFile")

Требование: исходный SQL начинается с `SELECT "LineFile" ...`.

### Алгоритм (устойчивый к пробелам/переносам)

1. Нормализовать только для поиска (без изменения оригинала):
   - пропустить leading whitespace
2. Проверить, что начало соответствует шаблону:
   - `SELECT` (case‑insensitive)
   - далее whitespace
   - далее `"LineFile"` (в двойных кавычках)
3. Найти позицию конца `"LineFile"` и заменить выражение SELECT‑списка на:
   - DB2 конкатенация: `expr1 || '|' || expr2 || '|' || expr3 ...`
4. При Custom режиме обязательно применить экранирование/NULL‑handling (см. ниже).

Если SQL не соответствует шаблону — вернуть ошибку "script is not modifiable" и пометить Script как `Failed`.

## 4.5. Формирование строки при Custom columns

### Разделитель

Строго `|`.

### NULL‑handling

Каждое выражение приводится к строке и `NULL` заменяется на пустую строку:

- `COALESCE(CHAR(expr), '')`

### Экранирование

Экранируем символы:

- `\` → `\\`
- `|` → `\|`
- `\r` → `\\r`
- `\n` → `\\n`

## 4.6. Нарезка файлов по 10 MiB

### Вход

Поток строк `IAsyncEnumerable<string>`, каждая строка уже готова к записи.

### Правила

- Кодировка задаётся конфигом (по умолчанию `utf-8`).
- Лимит: `maxFileBytes = 10 * 1024 * 1024`.
- Файл не превышает лимит.
- Строка не разрывается.

### Имена файлов

- `part-0001.txt`, `part-0002.txt`, …
- отдельные папки по группе/скрипту/варианту (см. `09-data-export-pipeline.md`)

## 4.7. Очередь, отмена, повторный запуск

- Start Run:
  - validate config snapshot
  - cleanup output (политика)
  - enqueue jobs в lanes
  - broadcast `Queued` в SignalR
- Cancel:
  - помечает `runId` cancelled
  - worker проверяет cancellation token между чтением строк/пакетами
  - статус `Cancelled`

Повторный запуск — новый `runId`, результаты предыдущего запуска очищаются по политике "перед стартом".

## 4.8. Observer hooks (точки расширения)

Observer реализуется как publish/subscribe внутри процесса:

- Application вызывает `IExportObserver` события (sync/async)
- можно регистрировать несколько обработчиков через DI

Подробный список событий — `10-observer-events.md`.
