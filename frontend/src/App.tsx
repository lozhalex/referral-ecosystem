import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { usePushSubscription } from './hooks/usePushSubscription';
import Login from './pages/Login';
import Register from './pages/Register';
import Profile from './pages/Profile';
import ChangePassword from './pages/ChangePassword';
import AdminDashboard from './pages/AdminDashboard';
import AdminAutoHelper from './pages/AdminAutoHelper';
import AdminDomovoy from './pages/AdminDomovoy';
import AdminHousing from './pages/AdminHousing';
import Home from './pages/Home';
import HomeGuest from './pages/HomeGuest';
import ProjectStub from './pages/ProjectStub';
import Scanner from './pages/Scanner';
import AdminEvents from './pages/AdminEvents';
import AutoHelper from './pages/AutoHelper';
import Domovoy from './pages/Domovoy';
import Tutor from './pages/tutor';
import AdminTutor from './pages/AdminTutor';
import Projects from './pages/Projects';
import AdminProjects from './pages/AdminProjects';
import AdminClubs from './pages/AdminClubs';
import AdminRentals from './pages/AdminRentals';
import Rentals from './pages/Rentals';
import Tickets from './pages/Tickets';
import SmartBenefits from './pages/SmartBenefits';
import Faq from './pages/Faq';
import Roadmap from './pages/Roadmap';
import RoadmapModule from './pages/RoadmapModule';
import Rcb from './pages/Rcb';
import ProtectedRoute from './components/ProtectedRoute';
import ReferralCapture from './components/ReferralCapture';
import { ModuleLayout } from './components/layout/ModuleLayout';
import EventsManager from './pages/Tickets/EventsManager';
import Support from './pages/Support';
import TicketsSettings from './pages/Tickets/Settings';
import AutoScanner from './pages/AutoHelper/Scanner';
import TicketsScanner from './pages/Tickets/Scanner';

const HomeRouter = () => {
  const token = localStorage.getItem('token');
  if (token) {
    return <Home />;
  }
  return <HomeGuest />;
};

// Push-инициализация после авторизации (19.docx): userId из JWT,
// перечитывается при смене маршрута (в т.ч. сразу после логина).
const PushInitializer = () => {
  const location = useLocation();
  const [userId, setUserId] = useState<number | null>(null);

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) { setUserId(null); return; }
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      setUserId(typeof payload.userId === 'number' ? payload.userId : null);
    } catch {
      setUserId(null);
    }
  }, [location.pathname]);

  usePushSubscription(userId);
  return null;
};

function App() {
  return (
    <BrowserRouter>
      <ReferralCapture />
      <PushInitializer />
      <Routes>
        <Route path="/" element={<HomeRouter />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/daylabor" element={<ProjectStub />} />
        <Route path="/poh" element={<ProjectStub />} />
        <Route path="/gruzchiki" element={<ProjectStub />} />
        <Route path="/carpooling" element={<ProjectStub />} />
        <Route path="/housing" element={<ProjectStub />} />
        <Route path="/booking" element={<ProjectStub />} />
        <Route path="/glamping" element={<ProjectStub />} />
        <Route path="/travel" element={<ProjectStub />} />
        <Route path="/building" element={<ProjectStub />} />
        <Route path="/eco" element={<ProjectStub />} />
        <Route path="/dating" element={<ProjectStub />} />
        <Route path="/smart-benefits" element={<SmartBenefits />} />
        <Route path="/faq" element={<Faq />} />
        <Route path="/roadmap" element={<Roadmap />} />
        <Route path="/roadmap/:slug" element={<RoadmapModule />} />
        <Route path="/rcb" element={<Rcb />} />
        <Route element={<ProtectedRoute />}>
          <Route 
            path="/events-manager" 
            element={<EventsManager />}
          />
          <Route
            path="/domovoy/*"
            element={
              <ModuleLayout module="domovoy">
                <Domovoy />
              </ModuleLayout>
            }
          />
          <Route
            path="/auto/*"
            element={
              <ModuleLayout module="auto">
                <AutoHelper />
              </ModuleLayout>
            }
          />
          <Route
            path="/tickets/*"
            element={
              <ModuleLayout module="tickets">
                <Tickets />
              </ModuleLayout>
            }
          />
          <Route
            path="/tutor/*"
            element={
              <ModuleLayout module="tutor">
                <Tutor />
              </ModuleLayout>
            }
          />
          <Route
            path="/projects/*"
            element={
              <ModuleLayout module="projects">
                <Projects />
              </ModuleLayout>
            }
          />
          <Route path="/tickets/settings" element={<TicketsSettings />} />
          <Route path="/tickets/scanner" element={<TicketsScanner />} />
          <Route path="/events" element={<Navigate to="/tickets/events" replace />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/support" element={<Support />} />
          <Route path="/change-password" element={<ChangePassword />} />
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/admin/events" element={<AdminEvents />} />
          <Route path="/admin/auto" element={<AdminAutoHelper />} />
          <Route path="/admin/domovoy" element={<AdminDomovoy />} />
          <Route path="/admin/housing" element={<AdminHousing />} />
          <Route path="/admin/tutor" element={<AdminTutor />} />
          <Route path="/admin/projects" element={<AdminProjects />} />
          <Route path="/admin/clubs" element={<AdminClubs />} />
          <Route path="/admin/rentals" element={<AdminRentals />} />
          <Route path="/rentals/*" element={<Rentals />} />
          <Route path="/scanner" element={<Scanner />} />
          <Route path="/auto/scanner" element={<AutoScanner />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;