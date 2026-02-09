using Microsoft.AspNetCore.SignalR;

namespace DbLoading.Server.Hubs;

/// SignalR Hub -- серверная точка подключения для WebSocket-клиентов.
/// Клиент (Angular) подключается к "/hubs/runs" и вызывает методы этого класса.
/// Hub автоматически управляет жизненным циклом соединений (connect/disconnect).
///
/// Группы (Groups) позволяют рассылать сообщения только тем клиентам,
/// которые подписались на конкретный запуск (runId), а не всем сразу.
public class RunsHub : Hub
{
    private readonly ILogger<RunsHub> _logger;

    public RunsHub(ILogger<RunsHub> logger)
    {
        _logger = logger;
    }

    // Вызывается автоматически при установке WebSocket-соединения клиентом.
    public override Task OnConnectedAsync()
    {
        _logger.LogInformation("SignalR connected connectionId={ConnectionId}", Context.ConnectionId);
        return base.OnConnectedAsync();
    }

    // Вызывается автоматически при разрыве соединения (клиент закрыл вкладку, потерял сеть и т.д.).
    public override Task OnDisconnectedAsync(Exception? exception)
    {
        if (exception != null)
        {
            _logger.LogWarning(exception, "SignalR disconnected with error connectionId={ConnectionId}", Context.ConnectionId);
        }
        else
        {
            _logger.LogInformation("SignalR disconnected connectionId={ConnectionId}", Context.ConnectionId);
        }

        return base.OnDisconnectedAsync(exception);
    }

    // Клиент вызывает этот метод через connection.invoke('JoinRunGroup', runId),
    // чтобы подписаться на обновления конкретного запуска.
    // После этого сервер может отправлять события только в эту группу.
    public async Task JoinRunGroup(string runId)
    {
        await Groups.AddToGroupAsync(Context.ConnectionId, $"runs:{runId}");
        _logger.LogInformation("SignalR join group runId={RunId} connectionId={ConnectionId}", runId, Context.ConnectionId);
    }

    // Клиент вызывает этот метод, чтобы отписаться от обновлений запуска.
    public async Task LeaveRunGroup(string runId)
    {
        await Groups.RemoveFromGroupAsync(Context.ConnectionId, $"runs:{runId}");
        _logger.LogInformation("SignalR leave group runId={RunId} connectionId={ConnectionId}", runId, Context.ConnectionId);
    }
}
