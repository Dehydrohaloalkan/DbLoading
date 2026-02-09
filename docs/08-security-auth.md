# 8. Безопасность и доступ

## 8.1. Текущий подход

Аутентификация и авторизация **удалены** из системы. Приложение работает без логина — все параметры подключения задаются в конфиге.

## 8.2. Учётные данные БД

Единые учётные данные для подключения к DB2 задаются в `config/app.json`:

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

- `dbUsername` / `dbPassword` — логин/пароль для подключения к БД
- `databaseId` — ID базы данных из `databases.json`
- `managerId` — ID менеджера из `streams.json`
- `streamId` — ID потока из `streams.json`

## 8.3. Контекст пользователя

`UserContext` формируется на backend из конфига при каждом запуске run. Фронтенд не передаёт никаких учётных данных.

## 8.4. SignalR

SignalR hub `/hubs/runs` работает без аутентификации. Любой клиент может подключиться и подписаться на события.

## 8.5. CORS

CORS настроен для `http://localhost:4200` (Angular dev server).

## 8.6. Логи

Запрещено логировать:
- DB password

Разрешено логировать:
- databaseId, managerId, streamId
- runId, groupId, scriptId
