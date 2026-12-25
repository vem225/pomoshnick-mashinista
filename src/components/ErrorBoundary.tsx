import { Component, type ReactNode } from "react";

type Props = { children: ReactNode };
type State = { failed: boolean };

/** Страховка от белого экрана: при ошибке интерфейса показывает сообщение и кнопку перезапуска. */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown): void {
    console.error("Ошибка интерфейса:", error);
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="app">
        <header className="topbar">
          <div className="logo" aria-hidden="true">
            🚆
          </div>
          <div className="topbar-text">
            <h1>Помощник машиниста</h1>
          </div>
        </header>
        <main className="content">
          <div className="card empty">
            <h2>Что-то пошло не так</h2>
            <p className="muted">
              Интерфейс столкнулся с ошибкой. Данные на устройстве не потеряны — они сохранены в памяти приложения.
              Нажмите кнопку, чтобы открыть приложение заново.
            </p>
            <button type="button" className="btn primary" onClick={() => window.location.reload()}>
              Перезапустить
            </button>
          </div>
        </main>
      </div>
    );
  }
}
