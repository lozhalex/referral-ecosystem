import { useLocation, useNavigate } from 'react-router-dom';
import Dashboard from './Dashboard';
import Explore from './Explore';
import MyProjects from './MyProjects';
import Profile from './Profile';
import Settings from './Settings';
import CreateProject from './CreateProject';
import ProjectDetails from './ProjectDetails';

export default function Projects() {
  const location = useLocation();
  const navigate = useNavigate();
  const pathname = location.pathname;

  const detailsMatch = pathname.match(/^\/projects\/(\d+)/);
  if (detailsMatch) {
    return <ProjectDetails projectId={Number(detailsMatch[1])} onBack={() => navigate('/projects/explore')} />;
  }
  const editMatch = pathname.match(/^\/projects\/edit\/(\d+)/);
  if (editMatch) {
    return <CreateProject editId={Number(editMatch[1])} onBack={() => navigate('/projects/my')} />;
  }
  if (pathname.startsWith('/projects/explore')) return <Explore />;
  if (pathname.startsWith('/projects/my')) return <MyProjects />;
  if (pathname.startsWith('/projects/profile')) return <Profile />;
  if (pathname.startsWith('/projects/settings')) return <Settings onBack={() => navigate('/projects')} />;
  if (pathname.startsWith('/projects/create')) return <CreateProject onBack={() => navigate('/projects')} />;
  return <Dashboard />;
}
