import { Injectable } from '@angular/core';
import { HubConnection, HubConnectionBuilder, HubConnectionState } from '@microsoft/signalr';
import { Subject } from 'rxjs';

export interface RunUpdatedEvent {
  runId: string;
  status: string;
  updatedAt: string;
}

export interface GroupUpdatedEvent {
  runId: string;
  groupId: string;
  status: string;
}

export interface ScriptUpdatedEvent {
  runId: string;
  groupId: string;
  scriptId: string;
  status: string;
  message?: string;
}

/**
 * SignalR -- библиотека для двустороннего real-time общения между клиентом и сервером
 * поверх WebSocket (с fallback на Long Polling если WS недоступен).
 *
 * Общая схема:
 *  1. Клиент устанавливает соединение с Hub на сервере (connect)
 *  2. Клиент подписывается на события (connection.on) -- сервер вызывает их через SendAsync
 *  3. Клиент может вызывать методы Hub (connection.invoke) -- например JoinRunGroup
 *  4. Сервер отправляет события только подписанным клиентам (через Groups)
 *
 * Subject из RxJS используется как мост: SignalR события -> Observable потоки,
 * на которые подписываются Angular-компоненты.
 */
@Injectable({
  providedIn: 'root'
})
export class SignalRService {
  private connection: HubConnection | null = null;
  private readonly hubUrl = '/hubs/runs';

  // Subject'ы для преобразования SignalR push-событий в Observable-потоки
  readonly runUpdated$ = new Subject<RunUpdatedEvent>();
  readonly groupUpdated$ = new Subject<GroupUpdatedEvent>();
  readonly scriptUpdated$ = new Subject<ScriptUpdatedEvent>();

  async connect(): Promise<void> {
    if (this.connection?.state === HubConnectionState.Connected) {
      return;
    }

    // HubConnectionBuilder -- точка входа для создания SignalR-соединения.
    // withUrl -- адрес Hub на сервере (должен совпадать с MapHub в Program.cs).
    // withAutomaticReconnect -- автоматическое переподключение при обрыве связи.
    this.connection = new HubConnectionBuilder()
      .withUrl(this.hubUrl)
      .withAutomaticReconnect()
      .build();

    // connection.on -- регистрация обработчиков серверных событий.
    // Имена событий ('run.updated', 'group.updated', 'script.updated')
    // должны совпадать с первым аргументом SendAsync на сервере (RunEventBroadcaster).
    this.connection.on('run.updated', (event: RunUpdatedEvent) => {
      this.runUpdated$.next(event);
    });

    this.connection.on('group.updated', (event: GroupUpdatedEvent) => {
      this.groupUpdated$.next(event);
    });

    this.connection.on('script.updated', (event: ScriptUpdatedEvent) => {
      this.scriptUpdated$.next(event);
    });

    // start() -- инициирует WebSocket-handshake с сервером
    await this.connection.start();
  }

  async disconnect(): Promise<void> {
    if (this.connection) {
      await this.connection.stop();
      this.connection = null;
    }
  }

  // invoke -- вызов серверного метода Hub (JoinRunGroup в RunsHub.cs).
  // После вызова сервер добавит это соединение в группу "runs:{runId}",
  // и клиент начнёт получать события только для этого запуска.
  async joinRunGroup(runId: string): Promise<void> {
    if (this.connection?.state === HubConnectionState.Connected) {
      await this.connection.invoke('JoinRunGroup', runId);
    }
  }

  async leaveRunGroup(runId: string): Promise<void> {
    if (this.connection?.state === HubConnectionState.Connected) {
      await this.connection.invoke('LeaveRunGroup', runId);
    }
  }

  async reconnect(): Promise<void> {
    if (this.connection) {
      await this.disconnect();
    }
    await this.connect();
  }
}
