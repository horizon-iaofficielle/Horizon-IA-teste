import React, { useMemo, useState } from 'react';
import {
  Check,
  LogOut,
  MessageSquare,
  Moon,
  MoreHorizontal,
  PanelLeft,
  Pencil,
  Search,
  SquarePen,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { AuthUser, Conversation, ThemeMode } from '../types/chat';
import { ChatLogo } from './ChatLogo';

interface SidebarProps {
  conversations: Conversation[];
  activeId: string | null;
  isOpen: boolean;
  theme: ThemeMode;
  authUser?: AuthUser | null;
  onLogout?: () => void;
  onToggleSidebar: () => void;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => void;
  onDeleteConversation: (id: string) => void;
  onToggleTheme: () => void;
}

function getDateGroupLabel(timestamp: number): string {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const oneDay = 24 * 60 * 60 * 1000;

  if (timestamp >= startOfToday) {
    return "Aujourd'hui";
  }
  if (timestamp >= startOfToday - oneDay) {
    return 'Hier';
  }
  if (timestamp >= startOfToday - 7 * oneDay) {
    return '7 derniers jours';
  }
  return 'Plus ancien';
}

const GROUP_ORDER = ["Aujourd'hui", 'Hier', '7 derniers jours', 'Plus ancien'];

export const Sidebar: React.FC<SidebarProps> = React.memo(({
  conversations,
  activeId,
  isOpen,
  theme,
  authUser,
  onLogout,
  onToggleSidebar,
  onNewChat,
  onSelectConversation,
  onRenameConversation,
  onDeleteConversation,
  onToggleTheme,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  const groupedConversations = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const filtered = conversations.filter((conv) => {
      if (!query) return true;
      if (conv.title.toLowerCase().includes(query)) return true;
      return conv.messages.some((m) => m.content.toLowerCase().includes(query));
    });

    const sorted = [...filtered].sort((a, b) => b.updatedAt - a.updatedAt);
    const groups: Record<string, Conversation[]> = {};
    for (const conv of sorted) {
      const label = getDateGroupLabel(conv.updatedAt);
      if (!groups[label]) groups[label] = [];
      groups[label].push(conv);
    }

    return GROUP_ORDER.filter((label) => groups[label]?.length > 0).map((label) => ({
      label,
      items: groups[label],
    }));
  }, [conversations, searchQuery]);

  const startRename = (conv: Conversation) => {
    setMenuOpenId(null);
    setEditingId(conv.id);
    setEditingTitle(conv.title);
  };

  const commitRename = (id: string) => {
    const trimmed = editingTitle.trim();
    if (trimmed) {
      onRenameConversation(id, trimmed);
    }
    setEditingId(null);
  };

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
          onClick={onToggleSidebar}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed md:static inset-y-0 left-0 z-40 flex flex-col bg-[#F9F9F9] dark:bg-[#171717] text-[#0D0D0D] dark:text-[#ECECEC] border-r border-black/[0.06] dark:border-white/[0.06] transition-transform duration-200 ease-out shrink-0 ${
          isOpen
            ? 'w-[260px] translate-x-0'
            : 'w-[260px] -translate-x-full md:w-0 md:translate-x-0 md:overflow-hidden md:border-r-0'
        }`}
        aria-label="Historique des conversations"
      >
        <div className="w-[260px] h-full flex flex-col">
          {/* Top Bar */}
          <div className="h-14 px-3 flex items-center justify-between shrink-0">
            <button
              type="button"
              onClick={onToggleSidebar}
              title="Fermer la barre latérale"
              className="w-10 h-10 rounded-lg flex items-center justify-center text-[#5D5D5D] dark:text-[#B4B4B4] hover:bg-[#ECECEC] dark:hover:bg-[#212121] hover:text-[#0D0D0D] dark:hover:text-white transition-colors cursor-pointer"
            >
              <PanelLeft className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setSearchOpen((prev) => !prev);
                  if (searchOpen) setSearchQuery('');
                }}
                title="Rechercher des chats"
                className={`w-10 h-10 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                  searchOpen
                    ? 'bg-[#ECECEC] dark:bg-[#212121] text-[#0D0D0D] dark:text-white'
                    : 'text-[#5D5D5D] dark:text-[#B4B4B4] hover:bg-[#ECECEC] dark:hover:bg-[#212121] hover:text-[#0D0D0D] dark:hover:text-white'
                }`}
              >
                <Search className="w-[18px] h-[18px]" />
              </button>
              <button
                type="button"
                onClick={onNewChat}
                title="Nouveau chat"
                className="w-10 h-10 rounded-lg flex items-center justify-center text-[#5D5D5D] dark:text-[#B4B4B4] hover:bg-[#ECECEC] dark:hover:bg-[#212121] hover:text-[#0D0D0D] dark:hover:text-white transition-colors cursor-pointer"
              >
                <SquarePen className="w-[18px] h-[18px]" />
              </button>
            </div>
          </div>

          {/* Primary Nouveau chat button */}
          <div className="px-2.5 pb-2 shrink-0">
            <button
              type="button"
              onClick={onNewChat}
              className="w-full flex items-center justify-between px-2.5 py-2.5 rounded-lg text-sm font-medium text-[#0D0D0D] dark:text-[#ECECEC] hover:bg-[#ECECEC] dark:hover:bg-[#212121] transition-colors cursor-pointer group"
            >
              <span className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
                <span className="w-7 h-7 rounded-full border border-black/10 dark:border-white/15 bg-white dark:bg-[#212121] flex items-center justify-center">
                  <ChatLogo className="w-4 h-4" />
                </span>
                <span>Nouveau chat</span>
              </span>
              <SquarePen className="w-4 h-4 text-[#676767] dark:text-[#9B9B9B] opacity-0 group-hover:opacity-100 transition-opacity" />
            </button>

            {searchOpen && (
              <div className="mt-2 relative">
                <Search className="w-3.5 h-3.5 text-[#676767] dark:text-[#9B9B9B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher..."
                  autoFocus
                  className="w-full pl-8 pr-8 py-1.5 text-sm rounded-lg bg-white dark:bg-[#212121] border border-black/10 dark:border-white/10 text-[#0D0D0D] dark:text-[#ECECEC] placeholder:text-[#8E8E8E] focus:outline-none focus:ring-1 focus:ring-black/20 dark:focus:ring-white/25"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#676767] hover:text-[#0D0D0D] dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Conversation History */}
          <div className="flex-1 overflow-y-auto px-2.5 py-1 space-y-5">
            {groupedConversations.length === 0 ? (
              <div className="px-3 py-6 text-xs text-[#7D7D7D] dark:text-[#8E8E8E]">
                {searchQuery
                  ? 'Aucune conversation trouvée.'
                  : 'Vos conversations récentes apparaîtront ici.'}
              </div>
            ) : (
              groupedConversations.map((group) => (
                <div key={group.label}>
                  <div className="px-2.5 pb-1.5 text-xs font-medium text-[#676767] dark:text-[#8E8E8E]">
                    {group.label}
                  </div>
                  <div className="space-y-0.5">
                    {group.items.map((conv) => {
                      const isActive = conv.id === activeId;
                      const isEditing = editingId === conv.id;
                      const isMenuOpen = menuOpenId === conv.id;

                      return (
                        <div
                          key={conv.id}
                          className={`relative group flex items-center rounded-lg transition-colors ${
                            isActive
                              ? 'bg-[#ECECEC] dark:bg-[#212121]'
                              : 'hover:bg-[#ECECEC]/70 dark:hover:bg-[#212121]/70'
                          }`}
                        >
                          {isEditing ? (
                            <div className="flex items-center gap-1 w-full px-2 py-1.5">
                              <input
                                type="text"
                                value={editingTitle}
                                onChange={(e) => setEditingTitle(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') commitRename(conv.id);
                                  if (e.key === 'Escape') setEditingId(null);
                                }}
                                autoFocus
                                className="flex-1 min-w-0 text-sm bg-white dark:bg-[#2F2F2F] px-2 py-0.5 rounded border border-black/15 dark:border-white/20 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => commitRename(conv.id)}
                                className="p-1 text-[#0D0D0D] dark:text-white hover:opacity-80 cursor-pointer"
                                title="Valider"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setMenuOpenId(null);
                                  onSelectConversation(conv.id);
                                }}
                                className="flex-1 min-w-0 flex items-center gap-2.5 px-2.5 py-2 text-left text-sm text-[#0D0D0D] dark:text-[#ECECEC] cursor-pointer"
                              >
                                <MessageSquare className="w-4 h-4 text-[#676767] dark:text-[#8E8E8E] shrink-0 hidden" />
                                <span className="truncate">{conv.title}</span>
                              </button>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setMenuOpenId(isMenuOpen ? null : conv.id);
                                }}
                                title="Options"
                                className={`mr-1.5 w-7 h-7 rounded-md flex items-center justify-center text-[#5D5D5D] dark:text-[#B4B4B4] hover:text-[#0D0D0D] dark:hover:text-white transition-opacity cursor-pointer shrink-0 ${
                                  isActive || isMenuOpen
                                    ? 'opacity-100'
                                    : 'opacity-0 group-hover:opacity-100'
                                }`}
                              >
                                <MoreHorizontal className="w-4 h-4" />
                              </button>
                            </>
                          )}

                          {isMenuOpen && (
                            <div
                              className="absolute right-2 top-9 z-50 w-36 rounded-xl bg-white dark:bg-[#2F2F2F] border border-black/10 dark:border-white/10 shadow-lg py-1"
                              onMouseLeave={() => setMenuOpenId(null)}
                            >
                              <button
                                type="button"
                                onClick={() => startRename(conv)}
                                className="w-full px-3 py-2 text-left text-sm flex items-center gap-2 text-[#0D0D0D] dark:text-[#ECECEC] hover:bg-[#F4F4F4] dark:hover:bg-white/10 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>Renommer</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setMenuOpenId(null);
                                  onDeleteConversation(conv.id);
                                }}
                                className="w-full px-3 py-2 text-left text-sm flex items-center gap-2 text-red-600 dark:text-red-400 hover:bg-[#F4F4F4] dark:hover:bg-white/10 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Supprimer</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Sidebar Footer */}
          <div className="p-2.5 border-t border-black/[0.06] dark:border-white/[0.06] shrink-0 space-y-1">
            <div className="flex items-center justify-between gap-1 px-2.5 py-2 rounded-lg">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-7 h-7 rounded-full bg-[#0D0D0D] dark:bg-white text-white dark:text-[#0D0D0D] text-xs font-semibold flex items-center justify-center shrink-0">
                  {(authUser?.name || authUser?.email || 'U').slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#0D0D0D] dark:text-[#ECECEC] truncate">
                    {authUser?.name || 'Mon espace'}
                  </div>
                  {authUser?.email && (
                    <div className="text-[11px] text-[#676767] dark:text-[#8E8E8E] truncate">
                      {authUser.email}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={onToggleTheme}
                  title={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[#5D5D5D] dark:text-[#B4B4B4] hover:bg-[#ECECEC] dark:hover:bg-[#212121] hover:text-[#0D0D0D] dark:hover:text-white transition-colors cursor-pointer"
                >
                  {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
                {onLogout && (
                  <button
                    type="button"
                    onClick={onLogout}
                    title="Se déconnecter"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-[#5D5D5D] dark:text-[#B4B4B4] hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
});
