import React from 'react';

interface ChatLogoProps {
  className?: string;
}

export const ChatLogo: React.FC<ChatLogoProps> = ({ className = 'w-5 h-5' }) => {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 2.75a4.25 4.25 0 0 1 3.74 2.23l4.15 2.4a4.25 4.25 0 0 1 1.56 5.8l-1.15 2a4.25 4.25 0 0 1-5.8 1.56l-2.5-1.44" />
      <path d="M12 21.25a4.25 4.25 0 0 1-3.74-2.23l-4.15-2.4a4.25 4.25 0 0 1-1.56-5.8l1.15-2a4.25 4.25 0 0 1 5.8-1.56l2.5 1.44" />
      <path d="M19.8 7.5a4.25 4.25 0 0 1 0 4.35v4.8a4.25 4.25 0 0 1-4.25 4.25h-2.3a4.25 4.25 0 0 1-4.25-4.25v-2.9" />
      <path d="M4.2 16.5a4.25 4.25 0 0 1 0-4.35V7.35A4.25 4.25 0 0 1 8.45 3.1h2.3A4.25 4.25 0 0 1 15 7.35v2.9" />
      <circle cx="12" cy="12" r="2.2" />
    </svg>
  );
};
