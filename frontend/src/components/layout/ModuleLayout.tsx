import { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { Header } from './Header';
import { BottomNav } from './BottomNav';
import { TabContent } from '../ui/TabContent';

interface ModuleLayoutProps {
  module: 'domovoy' | 'auto' | 'tickets' | 'tutor';
  children: ReactNode;
}

const DEEP_ROUTES: Record<string, string[]> = {
  domovoy: ['/domovoy/settings', '/domovoy/add-meter'],
  auto: ['/auto/cars/', '/auto/journal/', '/auto/add-record', '/auto/settings'],
  tickets: ['/tickets/settings', '/tickets/events/'],
  tutor: ['/tutor/settings', '/tutor/create', '/tutor/requests/'],
};

function isDeepRoute(pathname: string, module: string): boolean {
  const routes = DEEP_ROUTES[module] || [];
  return routes.some((route) => pathname.startsWith(route));
}

function getActiveTab(pathname: string, module: string): string {
  const base = `/${module}`;
  if (pathname === base) return 'home';
  const rest = pathname.slice(base.length + 1);
  const firstSegment = rest.split('/')[0];
  return firstSegment || 'home';
}

export function ModuleLayout({ module, children }: ModuleLayoutProps) {
  const location = useLocation();
  const isDeep = isDeepRoute(location.pathname, module);
  const activeTab = getActiveTab(location.pathname, module);

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ background: '#0f172a' }}
    >
      <Header module={module} showBack={isDeep} />

      <main
        className="flex-1 pb-20 px-4"
        style={{ paddingTop: '16px' }}
      >
        <TabContent tabKey={`${module}-${activeTab}`}>
          {children}
        </TabContent>
      </main>

      {!isDeep && <BottomNav module={module} />}
    </div>
  );
}