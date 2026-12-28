import { Link, NavLink } from 'react-router-dom';

const navItems = [
  { path: '/chat', icon: 'chat_bubble', label: 'Chat' },
  { path: '/memory', icon: 'database', label: 'Memory' },
];

export function ChatNavbar({ shellClassName }) {
  return (
    <nav className="fixed top-0 left-0 right-0 z-50 ghost-border border-x-0 border-t-0 bg-background/80 backdrop-blur-xl">
      <div className={`flex justify-between items-center gap-2 sm:gap-4 py-2.5 sm:py-4 ${shellClassName}`}>
        <div className="flex items-center min-w-0 flex-1">
          <Link
            to="/chat"
            className="inline-flex items-center gap-2.5 sm:gap-3 min-w-0 transition-opacity duration-200 hover:opacity-90"
          >
            <span className="ethereal-orb" aria-hidden />
            <h1
              className="font-headline text-[0.9375rem] sm:text-lg font-bold tracking-tight truncate"
              title="Chatbot AI"
            >
              <span className="text-on-surface">Chatbot</span>
              <span
                className="text-primary text-glow"
              >
                {' '}
                AI
              </span>
            </h1>
          </Link>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {navItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) =>
                `inline-flex items-center gap-1 sm:gap-2 px-2 sm:px-3.5 py-1 sm:py-1.5 rounded-full font-label text-[9px] sm:text-[11px] font-semibold uppercase tracking-[0.12em] sm:tracking-[0.14em] transition-all duration-200 ${
                  isActive
                    ? 'bg-primary/10 text-primary border border-primary/25 shadow-[0_0_15px_rgba(89,231,252,0.15)]'
                    : 'text-on-surface-variant/65 border border-transparent hover:text-on-surface hover:bg-surface-variant/30 active:scale-95'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className="material-symbols-outlined text-[15px] sm:text-[18px]"
                    style={isActive ? { fontVariationSettings: "'FILL' 1" } : undefined}
                    aria-hidden
                  >
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </div>
    </nav>
  );
}

