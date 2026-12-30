import { Component } from 'react';

/** En cas d'erreur d'affichage : un message et un bouton, jamais une page blanche. */
export default class ErrorScreen extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="splash">
        <div role="alert">
          Cet écran a rencontré un problème. Vos données sont conservées.
          <p><button className="btn btn-primary" onClick={() => location.reload()}>Recharger</button></p>
        </div>
      </div>
    );
  }
}
