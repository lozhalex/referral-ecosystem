import { useLocation, useNavigate } from 'react-router-dom';
import Dashboard from './Dashboard';
import MyRequests from './MyRequests';
import Teacher from './Teacher';
import Profile from './Profile';
import CreateRequest from './CreateRequest';
import RequestDetails from './RequestDetails';
import Settings from './Settings';
import SubjectTutors from './SubjectTutors';
import TutorPublicProfile from './TutorPublicProfile';

export default function Tutor() {
  const location = useLocation();
  const navigate = useNavigate();
  const pathname = location.pathname;

  const getActiveTab = () => {
    if (pathname === '/tutor' || pathname === '/tutor/') return 'dashboard';
    if (/^\/tutor\/requests\/\d+/.test(pathname)) return 'requestDetails';
    if (/^\/tutor\/subject\/\d+/.test(pathname)) return 'subjectTutors';
    if (/^\/tutor\/tutor\/\d+/.test(pathname)) return 'tutorProfile';
    if (pathname.startsWith('/tutor/requests')) return 'requests';
    if (pathname.startsWith('/tutor/teacher')) return 'teacher';
    if (pathname.startsWith('/tutor/profile')) return 'profile';
    if (pathname.startsWith('/tutor/create')) return 'create';
    if (pathname.startsWith('/tutor/settings')) return 'settings';
    return 'dashboard';
  };

  const activeTab = getActiveTab();

  switch (activeTab) {
    case 'requests':
      return <MyRequests />;
    case 'teacher':
      return <Teacher />;
    case 'profile':
      return <Profile />;
    case 'create':
      return <CreateRequest onBack={() => navigate('/tutor')} />;
    case 'requestDetails': {
      const id = Number(pathname.match(/^\/tutor\/requests\/(\d+)/)?.[1]);
      return <RequestDetails requestId={id} onBack={() => navigate('/tutor/requests')} />;
    }
    case 'subjectTutors': {
      const id = Number(pathname.match(/^\/tutor\/subject\/(\d+)/)?.[1]);
      return <SubjectTutors subjectId={id} onBack={() => navigate('/tutor')} />;
    }
    case 'tutorProfile': {
      const id = Number(pathname.match(/^\/tutor\/tutor\/(\d+)/)?.[1]);
      return <TutorPublicProfile userId={id} onBack={() => navigate(-1)} />;
    }
    case 'settings':
      return <Settings onBack={() => navigate('/tutor')} />;
    default:
      return <Dashboard />;
  }
}
