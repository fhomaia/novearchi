import photo from '../../../src/assets/about-hero.jpg';
import logo from '../../../src/assets/logo_9arq_vert_rgb_azul_pos_final_pc-removebg-preview.png';
import { Icon } from '../icons';

/**
 * The one public page. "Entrar com Google" goes to the protected area: Cloudflare Access
 * catches the request, sends the person through Google, and lets in only the team's accounts.
 */
export default function Login() {
  return (
    <div className="login">
      <section className="login-art">
        <img src={photo} alt="" className="login-photo" />
        <div className="login-shade" aria-hidden="true" />
        <div className="login-sun" aria-hidden="true" />
        <div className="login-pitch">
          <h2>
            Do primeiro sonho ao <em>último detalhe</em>.
          </h2>
          <div className="login-rule" aria-hidden="true" />
          <p>Área exclusiva da equipe Nove Arquitetura.</p>
        </div>
      </section>

      <section className="login-side">
        <div className="login-ring" aria-hidden="true" />
        <div className="login-moon" aria-hidden="true" />
        <div className="login-card">
          <img src={logo} alt="Nove Arquitetura" className="login-logo" />
          <div className="login-head">
            <h1>Bem-vindo(a)!</h1>
            <p>Entre com a sua conta Google da equipe.</p>
          </div>
          {/* A full page load into /api/*, the part Access guards: it sends the person through
              Google, and the Worker then redirects to the home page */}
          <a href="/api/admin/login" className="btn btn-google">
            <GoogleMark />
            Entrar com Google
          </a>
          <div className="login-note">
            <Icon name="shield" size={26} />
            <span>Só as contas autorizadas da equipe conseguem entrar.</span>
          </div>
        </div>
      </section>
    </div>
  );
}

function GoogleMark() {
  return (
    <span className="google-mark" aria-hidden="true">
      <svg width="18" height="18" viewBox="0 0 48 48">
        <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.2C12.4 13.7 17.7 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.8c4.3-4 6.9-9.9 6.9-17.2z" />
        <path fill="#FBBC05" d="M10.5 28.5c-.5-1.4-.8-2.9-.8-4.5s.3-3.1.8-4.5l-7.9-6.2C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.8-6.2z" />
        <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.8c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.2C6.6 42.6 14.6 48 24 48z" />
      </svg>
    </span>
  );
}
