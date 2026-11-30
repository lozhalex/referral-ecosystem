import { ReactNode } from 'react';

interface TabContentProps {
  children: ReactNode;
  tabKey: string;
}

export function TabContent({ children, tabKey }: TabContentProps) {
  return (
    <div
      key={tabKey}
      className="tab-content"
      style={{
        animation: 'fadeSlide 150ms ease-out',
      }}
    >
      {children}
    </div>
  );
}