import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { ChatNavbar } from '../components/Chat/ChatNavbar.jsx';

export function MainLayout() {
  const { pathname } = useLocation();
  const shell = 'relative z-[1] max-w-4xl mx-auto w-full px-4 sm:px-6';

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="relative min-h-dvh flex flex-col bg-background text-on-surface font-body">
      <div className="ethereal-stage" aria-hidden />

      <ChatNavbar shellClassName={shell} />

      <Outlet context={{ shell }} />
    </div>
  );
}
