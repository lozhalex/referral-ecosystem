import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Login from './pages/Login';
import Register from './pages/Register';
import Profile from './pages/Profile';
import ChangePassword from './pages/ChangePassword';
import AdminDashboard from './pages/AdminDashboard';
import AdminAutoHelper from './pages/AdminAutoHelper';
import AdminDomovoy from './pages/AdminDomovoy';
import Home from './pages/Home';
import HomeGuest from './pages/HomeGuest';
import ProjectStub from './pages/ProjectStub';
import Events from './pages/Events';
import Tickets from './pages/Tickets';
import Scanner from './pages/Scanner';
import AdminEvents from './pages/AdminEvents';
import AutoHelper from './pages/AutoHelper';
import Domovoy from './pages/Domovoy';
import SmartBenefits from './pages/SmartBenefits';
import ProtectedRoute from './components/ProtectedRoute';
import ReferralCapture from './components/ReferralCapture';

const HomeRouter = () => {
  const token = localStorage.getItem('token');
  if (token) {
    return <Home />;
  }
  return <HomeGuest />;
};

function App() {
  return (
    <BrowserRouter>
      <ReferralCapture />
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
        
        <Route element={<ProtectedRoute />}>
          <Route path="/auto" element={<AutoHelper />} />
          <Route path="/domovoy" element={<Domovoy />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/change-password" element={<ChangePassword />} />
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/admin/events" element={<AdminEvents />} />
          <Route path="/admin/auto" element={<AdminAutoHelper />} />
          <Route path="/admin/domovoy" element={<AdminDomovoy />} />
          <Route path="/events" element={<Events />} />
          <Route path="/tickets" element={<Tickets />} />
          <Route path="/scanner" element={<Scanner />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;