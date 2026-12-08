import { Navigate, useParams } from 'react-router-dom';

/** Old project pages: the project now opens in the board's side panel */
export default function ProjectRedirect() {
  const { id = '' } = useParams();
  return <Navigate to={`/projetos?projeto=${encodeURIComponent(id)}`} replace />;
}
