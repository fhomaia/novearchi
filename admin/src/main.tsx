import { StrictMode } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Layout from './Layout';
import Login from './pages/Login';
import Home from './pages/Home';
import Briefings from './pages/Briefings';
import BriefingDetail from './pages/BriefingDetail';
import BriefingCompare from './pages/BriefingCompare';
import Profile from './pages/Profile';
import Projects from './pages/Projects';
import ProjectRedirect from './pages/ProjectRedirect';
import Calendar from './pages/Calendar';
import './admin.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="briefings" element={<Briefings />} />
          <Route path="briefings/comparar" element={<BriefingCompare />} />
          <Route path="briefings/:id" element={<BriefingDetail />} />
          <Route path="perfil" element={<Profile />} />
          <Route path="projetos" element={<Projects />} />
          <Route path="projetos/:id" element={<ProjectRedirect />} />
          <Route path="calendario" element={<Calendar />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
