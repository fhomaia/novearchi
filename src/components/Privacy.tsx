import logo from '../assets/logo_9arq_vert_rgb_azul_pos_final_pc-removebg-preview.png';
import '../styles/privacy.css';

const CONTACT = '9arquitetura@gmail.com';

/** Privacy policy: the briefing form, the office's admin area and its link with Google Calendar */
const Privacy: React.FC = () => (
  <div className="privacy">
    <header className="privacy-header">
      <a href="/">
        <img src={logo} alt="Nove Arquitetura" className="privacy-logo" />
      </a>
    </header>
    <main className="privacy-main">
      <h1>Política de privacidade</h1>
      <p className="privacy-date">Atualizada em 7 de dezembro de 2026</p>

      <p>
        Esta política explica quais dados a Nove Arquitetura recebe pelo site www.9arquitetura.com.br, pelo formulário
        de briefing e pela área interna do escritório (admin.9arquitetura.com.br), e o que faz com eles.
      </p>

      <h2>Formulário de briefing</h2>
      <p>
        Quando você responde ao briefing, guardamos seu nome, telefone, e-mail e as respostas sobre o projeto. Usamos
        esses dados apenas para entender o que você deseja e preparar a proposta e o projeto. As respostas também nos
        chegam por e-mail.
      </p>

      <h2>Área interna do escritório</h2>
      <p>
        A área interna é usada somente pela equipe da Nove Arquitetura, com login. Nela ficam os dados dos projetos (cliente,
        contato, endereço, etapas, datas e arquivos como propostas). Arquivos enviados a clientes podem ser abertos por um
        link exclusivo, que deixa de funcionar quando o arquivo é trocado ou removido.
      </p>

      <h2>Google Agenda</h2>
      <p>
        A equipe pode conectar a área interna à conta Google do escritório. Com essa permissão, a área interna:
      </p>
      <ul>
        <li>
          cria uma agenda própria ("Nove Arquitetura · Projetos") e mantém nela os eventos de reuniões, visitas e entregas
          dos projetos;
        </li>
        <li>
          lê o título e o horário dos eventos das outras agendas escolhidas pela equipe, apenas para mostrá-los no
          calendário da área interna, para evitar marcar compromissos no mesmo horário. Esses eventos não são guardados
          nem alterados.
        </li>
      </ul>
      <p>
        O acesso fica guardado de forma criptografada e pode ser desfeito a qualquer momento pela própria área interna
        ("Desconectar") ou em myaccount.google.com/permissions.
      </p>
      <p>
        O uso e a transferência, para qualquer outro aplicativo, das informações recebidas das APIs do Google seguem a{' '}
        <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener noreferrer">
          Política de Dados do Usuário dos Serviços de API do Google
        </a>
        , incluindo os requisitos de Uso Limitado.
      </p>

      <h2>Com quem os dados são compartilhados</h2>
      <p>
        Não vendemos nem compartilhamos seus dados para publicidade. Eles ficam armazenados nos serviços que usamos para
        operar o site: Cloudflare (hospedagem e banco de dados), Resend (envio de e-mails) e Google (agenda, quando
        conectada).
      </p>

      <h2>Seus direitos</h2>
      <p>
        Você pode pedir para ver, corrigir ou apagar seus dados a qualquer momento, conforme a Lei Geral de Proteção de
        Dados (LGPD). Basta escrever para <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
      </p>
    </main>
  </div>
);

export default Privacy;
