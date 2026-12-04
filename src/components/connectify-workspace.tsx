"use client";

import {
  ArrowLeft,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  ImagePlus,
  Info,
  LogIn,
  LogOut,
  Mic,
  MessageCircle,
  MessageSquarePlus,
  Moon,
  MoreHorizontal,
  MicOff,
  Paperclip,
  Plus,
  Search,
  Send,
  Settings,
  Smile,
  Square,
  Sun,
  Users,
  Video,
  VideoOff,
  Phone,
  X,
  UserRound,
} from "lucide-react";
import { io, type Socket } from "socket.io-client";
import Link from "next/link";
import PwaInstallPrompt from "@/components/pwa-install-prompt";
import { mergeMessagesById } from "@/lib/chat-message-utils";
import {
  type FormEvent,
  type ChangeEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import styles from "./connectify-workspace.module.css";

export type ChatSummary = {
  id: string;
  name: string;
  about: string;
  avatarUrl: string | null;
  unreadCount: number;
  isGroup: boolean;
};

type MessageReceipt = {
  userId: string;
  deliveredAt: string | null;
  readAt: string | null;
};

export type ChatMessage = {
  id: string;
  senderId: string;
  body: string | null;
  createdAt: string;
  attachments: ChatAttachment[];
  receipts: MessageReceipt[];
};

type ChatAttachment = {
  id?: string;
  publicId?: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  downloadUrl?: string;
};

type UserSearchResult = {
  id: string;
  fullName: string;
  username: string;
  photoUrl: string | null;
  about: string;
};

type StatusSummary = {
  id: string;
  userId: string;
  fullName: string;
  username: string;
  photoUrl: string | null;
  kind: "text" | "image" | "video";
  text: string | null;
  mediaUrl: string | null;
  visibility: "everyone" | "contacts" | "nobody";
  expiresAt: string;
  createdAt: string;
  viewedByMe: boolean;
};

type StatusGroup = {
  userId: string;
  fullName: string;
  photoUrl: string | null;
  items: StatusSummary[];
  latest: StatusSummary;
  hasUnviewed: boolean;
};

type GroupMember = {
  id: string;
  fullName: string;
  username: string;
  photoUrl: string | null;
  about: string;
  role: "admin" | "member";
};

type PendingAttachment = {
  publicId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
};

type ThemePreference = "system" | "light" | "dark";
type WorkspaceSection = "chats" | "updates" | "groups";
type ChatFilter = "all" | "unread";
type RequestState = "idle" | "loading" | "loaded" | "error";
type MessageNotificationPreferences = {
  allowNotifications: boolean;
  messageNotifications: boolean;
  groupNotifications: boolean;
};

type ConnectifyWorkspaceProps = {
  isAuthenticated?: boolean;
  currentUserId?: string;
  userName?: string;
};

const EMOJIS = ["😀", "😂", "🥰", "👍", "❤️", "🎉", "👋", "✨"];
const THEME_STORAGE_KEY = "connectify-theme";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseChatSummary(value: unknown): ChatSummary | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== "string" || typeof value.name !== "string") return null;
  return {
    id: value.id,
    name: value.name,
    about: typeof value.about === "string" ? value.about : "",
    avatarUrl: typeof value.avatarUrl === "string" ? value.avatarUrl : null,
    unreadCount:
      typeof value.unreadCount === "number" && Number.isFinite(value.unreadCount)
        ? Math.max(0, value.unreadCount)
        : 0,
    isGroup: value.isGroup === true,
  };
}

function parseMessage(value: unknown): ChatMessage | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.id !== "string" ||
    typeof value.senderId !== "string" ||
    (typeof value.body !== "string" && value.body !== null) ||
    typeof value.createdAt !== "string"
  ) {
    return null;
  }
  return {
    id: value.id,
    senderId: value.senderId,
    body: value.body,
    createdAt: value.createdAt,
    attachments: Array.isArray(value.attachments)
      ? value.attachments
          .filter(
            (attachment): attachment is Record<string, unknown> =>
              isRecord(attachment) &&
              typeof attachment.fileName === "string" &&
              typeof attachment.mimeType === "string" &&
              typeof attachment.sizeBytes === "number" &&
              Number.isFinite(attachment.sizeBytes) &&
              attachment.sizeBytes > 0,
          )
          .map((attachment) => ({
            id: typeof attachment.id === "string" ? attachment.id : undefined,
            publicId:
              typeof attachment.publicId === "string"
                ? attachment.publicId
                : undefined,
            fileName: attachment.fileName as string,
            mimeType: attachment.mimeType as string,
            sizeBytes: attachment.sizeBytes as number,
            downloadUrl:
              typeof attachment.downloadUrl === "string"
                ? attachment.downloadUrl
                : undefined,
          }))
      : [],
    receipts: Array.isArray(value.receipts)
      ? value.receipts
          .filter(
            (receipt): receipt is Record<string, unknown> =>
              isRecord(receipt) && typeof receipt.userId === "string",
          )
          .map((receipt) => ({
            userId: receipt.userId as string,
            deliveredAt:
              typeof receipt.deliveredAt === "string"
                ? receipt.deliveredAt
                : null,
            readAt: typeof receipt.readAt === "string" ? receipt.readAt : null,
          }))
      : [],
  };
}

function parseUser(value: unknown): UserSearchResult | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.id !== "string" ||
    typeof value.fullName !== "string" ||
    typeof value.username !== "string"
  ) {
    return null;
  }
  return {
    id: value.id,
    fullName: value.fullName,
    username: value.username,
    photoUrl: typeof value.photoUrl === "string" ? value.photoUrl : null,
    about: typeof value.about === "string" ? value.about : "",
  };
}

function callErrorMessage(error: unknown, kind: "voice" | "video", fallback: string): string {
  const devices = kind === "video" ? "microphone and camera" : "microphone";
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "PermissionDeniedError") {
      return `Access to your ${devices} is blocked. Open this site's browser permissions, allow ${devices}, then reload Connectify.`;
    }
    if (error.name === "NotFoundError") {
      return kind === "video"
        ? "No microphone or camera is available on this device."
        : "No microphone is available on this device.";
    }
    if (error.name === "NotReadableError") {
      return kind === "video"
        ? "Your microphone or camera is being used by another app."
        : "Your microphone is being used by another app.";
    }
    if (error.name === "SecurityError") {
      return "Voice notes and calls require a secure HTTPS connection.";
    }
  }
  return error instanceof Error && error.message ? error.message : fallback;
}

function parseStatus(value: unknown): StatusSummary | null {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.userId !== "string" ||
    typeof value.fullName !== "string" ||
    typeof value.username !== "string" ||
    (typeof value.text !== "string" && value.text !== null) ||
    typeof value.expiresAt !== "string" ||
    typeof value.createdAt !== "string"
  ) return null;
  const kind =
    value.kind === "image" || value.kind === "video" ? value.kind : "text";
  const visibility =
    value.visibility === "everyone" || value.visibility === "nobody"
      ? value.visibility
      : "contacts";
  return {
    id: value.id,
    userId: value.userId,
    fullName: value.fullName,
    username: value.username,
    photoUrl: typeof value.photoUrl === "string" ? value.photoUrl : null,
    kind,
    text: typeof value.text === "string" ? value.text : null,
    mediaUrl: typeof value.mediaUrl === "string" ? value.mediaUrl : null,
    visibility,
    expiresAt: value.expiresAt,
    createdAt: value.createdAt,
    viewedByMe: value.viewedByMe === true,
  };
}

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

function timeLabel(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

async function responseError(response: Response, fallback: string) {
  try {
    const body: unknown = await response.json();
    if (isRecord(body)) {
      if (typeof body.error === "string") return body.error;
      if (isRecord(body.error) && typeof body.error.message === "string") {
        return body.error.message;
      }
      if (typeof body.message === "string") return body.message;
    }
  } catch {
    // Keep a useful fallback when the server response is not JSON.
  }
  return fallback;
}

function formatFileSize(sizeBytes: number) {
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  if (sizeBytes < 1024 * 1024) return `${Math.ceil(sizeBytes / 1024)} KB`;
  return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function ConnectifyWorkspace({
  isAuthenticated = false,
  currentUserId,
  userName,
}: ConnectifyWorkspaceProps) {
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [groups, setGroups] = useState<ChatSummary[]>([]);
  const [statuses, setStatuses] = useState<StatusSummary[]>([]);
  const [statusesStatus, setStatusesStatus] = useState<RequestState>("idle");
  const [statusesError, setStatusesError] = useState("");
  const [statusDraft, setStatusDraft] = useState("");
  const [statusMedia, setStatusMedia] = useState<File | null>(null);
  const [statusComposerOpen, setStatusComposerOpen] = useState(false);
  const [activeStatus, setActiveStatus] = useState<StatusSummary | null>(null);
  const [statusQueue, setStatusQueue] = useState<StatusSummary[]>([]);
  const [activeStatusIndex, setActiveStatusIndex] = useState(0);
  const [statusVisibility, setStatusVisibility] = useState<
    "everyone" | "contacts" | "nobody"
  >("contacts");
  const [statusSubmitting, setStatusSubmitting] = useState(false);
  const [groupMembers, setGroupMembers] = useState<GroupMember[]>([]);
  const [groupMembersStatus, setGroupMembersStatus] = useState<RequestState>("idle");
  const [groupMembersError, setGroupMembersError] = useState("");
  const [groupActionUserId, setGroupActionUserId] = useState("");
  const [sessionUserId, setSessionUserId] = useState(currentUserId ?? "");
  const [chatsStatus, setChatsStatus] = useState<RequestState>(
    isAuthenticated ? "loading" : "idle",
  );
  const [chatsError, setChatsError] = useState("");
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const [notificationPreferencesReady, setNotificationPreferencesReady] = useState(!isAuthenticated);
  const [messagesByChat, setMessagesByChat] = useState<
    Record<string, ChatMessage[]>
  >({});
  const [messagesStatus, setMessagesStatus] = useState<RequestState>("idle");
  const [messagesError, setMessagesError] = useState("");
  const [messageReloadKey, setMessageReloadKey] = useState(0);
  const [section, setSection] = useState<WorkspaceSection>("chats");
  const [filter, setFilter] = useState<ChatFilter>("all");
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [recordingVoiceNote, setRecordingVoiceNote] = useState(false);
  const [voiceNoteDuration, setVoiceNoteDuration] = useState(0);
  const [pendingAttachments, setPendingAttachments] = useState<
    PendingAttachment[]
  >([]);
  const [attachmentError, setAttachmentError] = useState("");
  const [sendError, setSendError] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newChatMode, setNewChatMode] = useState<
    "direct" | "group" | "add-member"
  >("direct");
  const [groupName, setGroupName] = useState("");
  const [selectedGroupMemberIds, setSelectedGroupMemberIds] = useState<string[]>([]);
  const [userQuery, setUserQuery] = useState("");
  const [users, setUsers] = useState<UserSearchResult[]>([]);
  const [usersStatus, setUsersStatus] = useState<RequestState>("idle");
  const [usersError, setUsersError] = useState("");
  const [userSearchReloadKey, setUserSearchReloadKey] = useState(0);
  const [creatingChatFor, setCreatingChatFor] = useState<string | null>(null);
  const [createChatError, setCreateChatError] = useState("");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [theme, setTheme] = useState<ThemePreference>("system");
  const [themeReady, setThemeReady] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [themeError, setThemeError] = useState("");
  const [logoutLoading, setLogoutLoading] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [mobileConversationOpen, setMobileConversationOpen] = useState(false);
  const [realtimeStatus, setRealtimeStatus] = useState<
    "connecting" | "connected" | "unavailable"
  >(
    isAuthenticated && process.env.NEXT_PUBLIC_REALTIME_URL
      ? "connecting"
      : "unavailable",
  );
  const [typingUserId, setTypingUserId] = useState("");
  const [activeCall, setActiveCall] = useState<{
    callId: string;
    conversationId: string;
    kind: "voice" | "video";
    incoming: boolean;
  } | null>(null);
  const [callConnectionState, setCallConnectionState] = useState<RTCPeerConnectionState>("new");
  const [microphoneEnabled, setMicrophoneEnabled] = useState(true);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [remotePlaybackBlocked, setRemotePlaybackBlocked] = useState(false);
  const [callStarting, setCallStarting] = useState(false);
  const [incomingCall, setIncomingCall] = useState<{
    callId: string;
    conversationId: string;
    callerId: string;
    kind: "voice" | "video";
    sdp?: string;
  } | null>(null);
  const [callError, setCallError] = useState("");
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const currentCallIdRef = useRef<string | null>(null);
  const callStartingRef = useRef(false);
  const callAnswerTimeoutRef = useRef<number | null>(null);
  const pendingIceCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const userSearchInputRef = useRef<HTMLInputElement>(null);
  const messageInputRef = useRef<HTMLInputElement>(null);
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const statusMediaInputRef = useRef<HTMLInputElement>(null);
  const voiceRecorderRef = useRef<MediaRecorder | null>(null);
  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
    if (remoteVideoRef.current && remoteStreamRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
      void remoteVideoRef.current.play()
        .then(() => remoteAudioRef.current?.play())
        .then(() => setRemotePlaybackBlocked(false))
        .catch(() => setRemotePlaybackBlocked(true));
    }
  }, [activeCall, incomingCall]);
  const voiceStreamRef = useRef<MediaStream | null>(null);
  const voiceChunksRef = useRef<Blob[]>([]);
  const voiceTimerRef = useRef<number | null>(null);
  const discardVoiceRecordingRef = useRef(false);
  const realtimeSocketRef = useRef<Socket | null>(null);
  const joinedConversationsRef = useRef(new Set<string>());
  const messagesLoadingRef = useRef(new Set<string>());
  const realtimeMessagesDuringLoadRef = useRef(
    new Map<string, Map<string, ChatMessage>>(),
  );
  const typingTimeoutRef = useRef<number | null>(null);
  const typingConversationRef = useRef<string | null>(null);
  const selectedChatIdRef = useRef<string | null>(selectedChatId);
  const notificationPreferencesRef = useRef<MessageNotificationPreferences | null>(null);
  const chatSummariesRef = useRef(new Map<string, ChatSummary>());
  const themeChangedByUserRef = useRef(false);
  const updateSelectedChatId = useCallback((id: string | null) => {
    selectedChatIdRef.current = id;
    setSelectedChatId(id);
  }, []);
  const threadRef = useRef<HTMLDivElement>(null);
  const selectedChat =
    [...chats, ...groups].find((chat) => chat.id === selectedChatId) ?? null;
  const activeUserId = currentUserId || sessionUserId;
  const selectedMessages = selectedChatId
    ? messagesByChat[selectedChatId] ?? []
    : [];

  useEffect(() => () => {
    discardVoiceRecordingRef.current = true;
    if (callAnswerTimeoutRef.current !== null) {
      window.clearTimeout(callAnswerTimeoutRef.current);
    }
    if (voiceTimerRef.current !== null) {
      window.clearInterval(voiceTimerRef.current);
    }
    if (voiceRecorderRef.current?.state === "recording") {
      voiceRecorderRef.current.stop();
    }
    voiceStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  const fetchChats = useCallback(
    async (signal?: AbortSignal, silent = false) => {
      if (!isAuthenticated) {
        setChats([]);
        setGroups([]);
        setMessagesByChat({});
        setChatsStatus("idle");
        updateSelectedChatId(null);
        setMobileConversationOpen(false);
        return;
      }
      if (!silent) {
        setChatsStatus("loading");
        setChatsError("");
      }
      try {
        const response = await fetch("/api/chats", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          signal,
        });
        if (!response.ok) {
          throw new Error(await responseError(response, "Chats could not be loaded."));
        }
        const body: unknown = await response.json();
        if (!isRecord(body) || !Array.isArray(body.chats)) {
          throw new Error("The chats response had an unexpected format.");
        }
        const parsed = body.chats
          .map(parseChatSummary)
          .filter((chat): chat is ChatSummary => chat !== null);
        setChats(parsed.filter((chat) => !chat.isGroup));
        setGroups(parsed.filter((chat) => chat.isGroup));
        if (!silent) setChatsStatus("loaded");
      } catch (error) {
        if (signal?.aborted) return;
        if (!silent) {
          setChatsError(
            error instanceof Error ? error.message : "Chats could not be loaded.",
          );
          setChatsStatus("error");
        }
      }
    },
    [isAuthenticated, updateSelectedChatId],
  );

  const fetchStatuses = useCallback(
    async (signal?: AbortSignal) => {
      if (!isAuthenticated) {
        setStatuses([]);
        setStatusesStatus("idle");
        return;
      }
      setStatusesStatus("loading");
      setStatusesError("");
      try {
        const response = await fetch("/api/status", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          signal,
        });
        if (!response.ok) {
          throw new Error(
            await responseError(response, "Statuses could not be loaded."),
          );
        }
        const result: unknown = await response.json();
        if (!isRecord(result) || !Array.isArray(result.statuses)) {
          throw new Error("The statuses response had an unexpected format.");
        }
        const items = result.statuses
          .map(parseStatus)
          .filter((status): status is StatusSummary => status !== null);
        if (signal?.aborted) return;
        setStatuses(items);
        setStatusesStatus("loaded");
      } catch (error) {
        if (signal?.aborted) return;
        setStatusesError(
          error instanceof Error ? error.message : "Statuses could not be loaded.",
        );
        setStatusesStatus("error");
      }
    },
    [isAuthenticated],
  );

  const fetchGroupMembers = useCallback(
    async (conversationId: string, signal?: AbortSignal) => {
      setGroupMembersStatus("loading");
      setGroupMembersError("");
      try {
        const response = await fetch(
          `/api/groups/${encodeURIComponent(conversationId)}/members`,
          {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store",
            signal,
          },
        );
        if (!response.ok) {
          throw new Error(
            await responseError(response, "Group members could not be loaded."),
          );
        }
        const result: unknown = await response.json();
        if (!isRecord(result) || !Array.isArray(result.members)) {
          throw new Error("The group members response had an unexpected format.");
        }
        const members = result.members.filter(
          (member): member is GroupMember =>
            isRecord(member) &&
            typeof member.id === "string" &&
            typeof member.fullName === "string" &&
            typeof member.username === "string" &&
            (member.role === "admin" || member.role === "member"),
        ).map((member) => ({
          id: member.id,
          fullName: member.fullName,
          username: member.username,
          photoUrl: typeof member.photoUrl === "string" ? member.photoUrl : null,
          about: typeof member.about === "string" ? member.about : "",
          role: member.role,
        }));
        if (signal?.aborted) return;
        setGroupMembers(members);
        setGroupMembersStatus("loaded");
      } catch (error) {
        if (signal?.aborted) return;
        setGroupMembersError(
          error instanceof Error
            ? error.message
            : "Group members could not be loaded.",
        );
        setGroupMembersStatus("error");
      }
    },
    [],
  );

  useEffect(() => {
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Load server chat data when the workspace mounts.
    void fetchChats(controller.signal);
    return () => controller.abort();
  }, [fetchChats]);

  useEffect(() => {
    chatSummariesRef.current = new Map(
      [...chats, ...groups].map((chat) => [chat.id, chat])
    );
  }, [chats, groups]);

  useEffect(() => {
    if (!isAuthenticated) {
      notificationPreferencesRef.current = null;
      return;
    }
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Load notification settings before opening the realtime connection.
    setNotificationPreferencesReady(false);
    void (async () => {
      try {
        const response = await fetch("/api/settings", {
          method: "GET",
          credentials: "same-origin",
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(await responseError(response, "Notification preferences could not be loaded."));
        }
        const result: unknown = await response.json();
        if (!isRecord(result) || (
          "settings" in result &&
          result.settings !== null &&
          result.settings !== undefined &&
          !isRecord(result.settings)
        )) {
          throw new Error("The notification settings response had an unexpected format.");
        }
        const settings = isRecord(result.settings) ? result.settings : {};
        notificationPreferencesRef.current = {
          allowNotifications: settings.allowNotifications !== false,
          messageNotifications: settings.messageNotifications !== false,
          groupNotifications: settings.groupNotifications !== false,
        };
      } catch (error) {
        if (controller.signal.aborted) return;
        notificationPreferencesRef.current = null;
        console.error("Browser notification preferences could not be loaded:", error);
      } finally {
        if (!controller.signal.aborted) setNotificationPreferencesReady(true);
      }
    })();
    return () => controller.abort();
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) return;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Load status data for the chat story strip.
    void fetchStatuses(controller.signal);
    return () => controller.abort();
  }, [fetchStatuses, isAuthenticated]);

  useEffect(() => {
    if (section !== "updates") return;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Load statuses when the user opens the updates section.
    void fetchStatuses(controller.signal);
    return () => controller.abort();
  }, [fetchStatuses, section]);

  useEffect(() => {
    if (!detailsOpen || !selectedChat?.isGroup) return;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Load members when group details open.
    void fetchGroupMembers(selectedChat.id, controller.signal);
    return () => controller.abort();
  }, [detailsOpen, fetchGroupMembers, selectedChat?.id, selectedChat?.isGroup]);

  useEffect(() => {
    if (!isAuthenticated || !notificationPreferencesReady) {
      realtimeSocketRef.current = null;
      return;
    }
    const realtimeUrl = process.env.NEXT_PUBLIC_REALTIME_URL;
    if (!realtimeUrl) return;
    const controller = new AbortController();
    const joinedConversations = joinedConversationsRef.current;
    let socket: Socket | null = null;
    void (async () => {
      try {
        const response = await fetch("/api/realtime-token", {
          method: "GET",
          credentials: "same-origin",
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(
            await responseError(response, "Live updates could not be started."),
          );
        }
        const body: unknown = await response.json();
        if (!isRecord(body) || typeof body.token !== "string") {
          throw new Error("The realtime token response had an unexpected format.");
        }
        if (controller.signal.aborted) return;
        socket = io(realtimeUrl, {
          auth: { token: body.token },
          withCredentials: true,
        });
        realtimeSocketRef.current = socket;
        socket.on("connect", () => setRealtimeStatus("connected"));
        socket.on("disconnect", () => {
          joinedConversations.clear();
          setRealtimeStatus("unavailable");
        });
        socket.on("connect_error", () => setRealtimeStatus("unavailable"));
        socket.on("message:new", (input: unknown) => {
          const message = parseMessage(input);
          if (!message) return;
          const conversationId =
            isRecord(input) && typeof input.conversationId === "string"
              ? input.conversationId
              : "";
          if (!conversationId) return;
          const preferences = notificationPreferencesRef.current;
          const conversation = chatSummariesRef.current.get(conversationId);
          const shouldNotify =
            document.visibilityState !== "visible" ||
            !document.hasFocus() ||
            selectedChatIdRef.current !== conversationId;
          const conversationNotificationsEnabled = conversation?.isGroup
            ? preferences?.groupNotifications
            : preferences?.messageNotifications;
          if (
            activeUserId &&
            conversation &&
            message.senderId !== activeUserId &&
            preferences?.allowNotifications &&
            conversationNotificationsEnabled &&
            shouldNotify &&
            typeof Notification !== "undefined" &&
            Notification.permission === "granted"
          ) {
            try {
              const notification = new Notification(conversation.name, {
                body: "You received a new message.",
                icon: "/icons/connectify.svg",
                tag: `connectify-message-${message.id}`,
              });
              notification.onclick = () => {
                window.focus();
                notification.close();
              };
            } catch (error) {
              console.error("Browser message notification could not be shown:", error);
            }
          }
          if (messagesLoadingRef.current.has(conversationId)) {
            const duringLoad =
              realtimeMessagesDuringLoadRef.current.get(conversationId) ??
              new Map<string, ChatMessage>();
            duringLoad.set(message.id, message);
            realtimeMessagesDuringLoadRef.current.set(conversationId, duringLoad);
          }
          if (selectedChatIdRef.current === conversationId) {
            setMessagesByChat((current) => {
              const existing = current[conversationId] ?? [];
              const merged = mergeMessagesById(existing, [message]);
              return merged.length === existing.length
                ? current
                : { ...current, [conversationId]: merged };
            });
            setMessagesStatus("loaded");
          } else {
            void fetchChats(undefined, true);
          }
        });
        socket.on("message:edited", (input: unknown) => {
          if (!isRecord(input) || typeof input.id !== "string") return;
          setMessagesByChat((current) => {
            const conversationId =
              typeof input.conversationId === "string"
                ? input.conversationId
                : selectedChatIdRef.current;
            if (!conversationId) return current;
            return {
              ...current,
              [conversationId]: (current[conversationId] ?? []).map((item) =>
                item.id === input.id
                  ? { ...item, body: typeof input.body === "string" ? input.body : item.body }
                  : item,
              ),
            };
          });
        });
        socket.on("conversation:settings", () => {
          void fetchChats(undefined, true);
        });
        for (const receiptEvent of ["message:delivered", "message:read"] as const) {
          socket.on(receiptEvent, (input: unknown) => {
            if (
              !isRecord(input) ||
              typeof input.conversationId !== "string" ||
              typeof input.userId !== "string" ||
              !Array.isArray(input.messageIds)
            ) return;
            const messageIds = new Set(
              input.messageIds.filter((id): id is string => typeof id === "string"),
            );
            const field = receiptEvent === "message:read" ? "readAt" : "deliveredAt";
            setMessagesByChat((current) => ({
              ...current,
              [input.conversationId as string]: (
                current[input.conversationId as string] ?? []
              ).map((message) => {
                if (!messageIds.has(message.id)) return message;
                const receipts = [...message.receipts];
                const index = receipts.findIndex(
                  (receipt) => receipt.userId === input.userId,
                );
                const updated = {
                  userId: input.userId as string,
                  deliveredAt:
                    field === "deliveredAt"
                      ? new Date().toISOString()
                      : receipts[index]?.deliveredAt ?? null,
                  readAt:
                    field === "readAt"
                      ? new Date().toISOString()
                      : receipts[index]?.readAt ?? null,
                };
                if (index >= 0) receipts[index] = updated;
                else receipts.push(updated);
                return { ...message, receipts };
              }),
            }));
          });
        }
        socket.on("message:deleted", (input: unknown) => {
          if (!isRecord(input) || typeof input.id !== "string") return;
          setMessagesByChat((current) => {
            const conversationId =
              typeof input.conversationId === "string"
                ? input.conversationId
                : selectedChatIdRef.current;
            if (!conversationId) return current;
            return {
              ...current,
              [conversationId]: (current[conversationId] ?? []).map((item) =>
                item.id === input.id ? { ...item, body: null, attachments: [] } : item,
              ),
            };
          });
        });
        socket.on("typing:start", (input: unknown) => {
          if (
            !isRecord(input) ||
            input.conversationId !== selectedChatIdRef.current ||
            typeof input.userId !== "string" ||
            input.userId === activeUserId
          ) return;
          setTypingUserId(input.userId);
          if (typingTimeoutRef.current !== null) {
            window.clearTimeout(typingTimeoutRef.current);
          }
          typingTimeoutRef.current = window.setTimeout(
            () => setTypingUserId(""),
            3000,
          );
        });
        socket.on("typing:stop", (input: unknown) => {
          if (
            isRecord(input) &&
            input.conversationId === selectedChatIdRef.current
          ) {
            setTypingUserId("");
          }
        });
        socket.on("call:offer", (input: unknown) => {
          if (
            !isRecord(input) ||
            typeof input.callId !== "string" ||
            typeof input.conversationId !== "string" ||
            (input.kind !== "voice" && input.kind !== "video") ||
            typeof input.callerId !== "string" ||
            typeof input.sdp !== "string"
          ) return;
          if (currentCallIdRef.current !== null || callStartingRef.current) {
            if (input.callId !== currentCallIdRef.current) {
              socket?.emit("call:end", {
                conversationId: input.conversationId,
                callId: input.callId,
                kind: input.kind
              });
            }
            return;
          }
          currentCallIdRef.current = input.callId;
          pendingIceCandidatesRef.current = [];
          setCallError("");
          setIncomingCall({
            callId: input.callId,
            conversationId: input.conversationId,
            callerId: input.callerId,
            kind: input.kind,
            sdp: input.sdp
          });
        });
        socket.on("call:answer", async (input: unknown) => {
          if (
            !isRecord(input) ||
            typeof input.sdp !== "string" ||
            typeof input.callId !== "string" ||
            input.callId !== currentCallIdRef.current
          ) return;
          const peer = peerConnectionRef.current;
          if (!peer || peer.signalingState !== "have-local-offer") return;
          try {
            await peer.setRemoteDescription({
              type: "answer",
              sdp: input.sdp
            });
            await flushPendingIceCandidates(peer);
          } catch (error) {
            setCallError(error instanceof Error ? error.message : "The call could not connect.");
          }
        });
        socket.on("call:ice", async (input: unknown) => {
          if (
            !isRecord(input) ||
            typeof input.callId !== "string" ||
            input.callId !== currentCallIdRef.current ||
            !isRecord(input.candidate) ||
            typeof input.candidate.candidate !== "string"
          ) return;
          const candidate: RTCIceCandidateInit = {
            candidate: input.candidate.candidate,
            sdpMid: typeof input.candidate.sdpMid === "string" ? input.candidate.sdpMid : undefined,
            sdpMLineIndex:
              typeof input.candidate.sdpMLineIndex === "number"
                ? input.candidate.sdpMLineIndex
                : undefined,
            usernameFragment:
              typeof input.candidate.usernameFragment === "string"
                ? input.candidate.usernameFragment
                : undefined
          };
          const peer = peerConnectionRef.current;
          if (!peer?.remoteDescription) {
            pendingIceCandidatesRef.current.push(candidate);
            return;
          }
          try {
            await peer.addIceCandidate(candidate);
          } catch (error) {
            setCallError(error instanceof Error ? error.message : "The call network connection failed.");
          }
        });
        socket.on("call:end", (input: unknown) => {
          if (
            !isRecord(input) ||
            typeof input.callId !== "string" ||
            input.callId !== currentCallIdRef.current
          ) return;
          const unavailable = input.reason === "unavailable";
          endCall(false);
          if (unavailable) {
            setCallError("This contact is not accepting calls right now.");
          }
        });
      } catch {
        if (!controller.signal.aborted) setRealtimeStatus("unavailable");
      }
    })();
    return () => {
      controller.abort();
      socket?.disconnect();
      joinedConversations.clear();
      if (realtimeSocketRef.current === socket) realtimeSocketRef.current = null;
      if (typingTimeoutRef.current !== null) {
        window.clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = null;
      }
      typingConversationRef.current = null;
    };
  }, [activeUserId, fetchChats, isAuthenticated, notificationPreferencesReady]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const socket = realtimeSocketRef.current;
    if (!socket?.connected || !selectedChatId) return;
    socket.emit(
      "conversation:join",
      { conversationId: selectedChatId },
      (result: { ok: boolean; error?: string }) => {
        if (!result.ok) {
          joinedConversationsRef.current.delete(selectedChatId);
          setRealtimeStatus("unavailable");
          return;
        }
        joinedConversationsRef.current.add(selectedChatId);
        setRealtimeStatus("connected");
      },
    );
    setTypingUserId("");
  }, [realtimeStatus, selectedChatId]);

  useEffect(() => {
    if (currentUserId || !isAuthenticated) return;
    const controller = new AbortController();
    void fetch("/api/auth/me", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) return;
        const body: unknown = await response.json();
        if (
          isRecord(body) &&
          isRecord(body.user) &&
          typeof body.user.id === "string"
        ) {
          setSessionUserId(body.user.id);
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [currentUserId, isAuthenticated]);

  useEffect(() => {
    if (!selectedChatId || !isAuthenticated) return;
    const controller = new AbortController();
    const loadingMessages = messagesLoadingRef.current;
    const messagesReceivedDuringLoad = realtimeMessagesDuringLoadRef.current;
    loadingMessages.add(selectedChatId);
    messagesReceivedDuringLoad.set(selectedChatId, new Map());
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Mark messages as loading for the selected chat.
    setMessagesStatus("loading");
    setMessagesError("");
    void (async () => {
      try {
        const response = await fetch(
          `/api/chats/${encodeURIComponent(selectedChatId)}/messages`,
          {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store",
            signal: controller.signal,
          },
        );
        if (!response.ok) {
          throw new Error(
            await responseError(response, "Messages could not be loaded."),
          );
        }
        const body: unknown = await response.json();
        if (!isRecord(body) || !Array.isArray(body.messages)) {
          throw new Error("The messages response had an unexpected format.");
        }
        const messages = body.messages
          .map(parseMessage)
          .filter((message): message is ChatMessage => message !== null);
        if (controller.signal.aborted) return;
        const receivedWhileLoading = [
          ...(messagesReceivedDuringLoad.get(selectedChatId)?.values() ?? []),
        ];
        const mergedMessages = mergeMessagesById(messages, receivedWhileLoading);
        setMessagesByChat((current) => ({
          ...current,
          [selectedChatId]: mergedMessages,
        }));
        loadingMessages.delete(selectedChatId);
        messagesReceivedDuringLoad.delete(selectedChatId);
        setMessagesStatus("loaded");
        void fetchChats(undefined, true);
      } catch (error) {
        if (controller.signal.aborted) return;
        loadingMessages.delete(selectedChatId);
        messagesReceivedDuringLoad.delete(selectedChatId);
        setMessagesError(
          error instanceof Error
            ? error.message
            : "Messages could not be loaded.",
        );
        setMessagesStatus("error");
      }
    })();
    return () => {
      controller.abort();
      loadingMessages.delete(selectedChatId);
      messagesReceivedDuringLoad.delete(selectedChatId);
    };
  }, [fetchChats, isAuthenticated, messageReloadKey, selectedChatId]);

  useEffect(() => {
    if (
      !selectedChatId ||
      !isAuthenticated ||
      realtimeStatus === "connected"
    ) return;
    const controller = new AbortController();
    let checking = false;
    const loadRecentMessages = async () => {
      if (checking) return;
      checking = true;
      try {
        const response = await fetch(
          `/api/chats/${encodeURIComponent(selectedChatId)}/messages?limit=20`,
          {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store",
            signal: controller.signal,
          },
        );
        if (!response.ok) {
          throw new Error(
            await responseError(response, "New messages could not be checked."),
          );
        }
        const body: unknown = await response.json();
        if (!isRecord(body) || !Array.isArray(body.messages)) {
          throw new Error("The new message response had an unexpected format.");
        }
        const recentMessages = body.messages
          .map(parseMessage)
          .filter((message): message is ChatMessage => message !== null);
        setMessagesByChat((current) => {
          const existing = current[selectedChatId] ?? [];
          const merged = mergeMessagesById(existing, recentMessages);
          return merged.length === existing.length
            ? current
            : { ...current, [selectedChatId]: merged };
        });
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error(
            "Could not check for new messages while realtime is unavailable:",
            error instanceof Error ? error.message : error,
          );
        }
      } finally {
        checking = false;
      }
    };
    void loadRecentMessages();
    const timer = window.setInterval(() => void loadRecentMessages(), 5000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [isAuthenticated, realtimeStatus, selectedChatId]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === "light" || saved === "dark" || saved === "system") {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- Restore the saved user preference after hydration.
        setTheme(saved);
      }
    } catch {
      // Storage can be disabled by the browser or privacy settings.
    } finally {
      setThemeReady(true);
    }
  }, []);

  useEffect(() => {
    if (!themeReady) return;
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // The selected theme remains active for this render if storage is unavailable.
    }
  }, [theme, themeReady]);

  useEffect(() => {
    if (!isAuthenticated) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/settings", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(
            await responseError(response, "Theme preference could not be loaded."),
          );
        }
        const result: unknown = await response.json();
        const savedTheme =
          isRecord(result) && isRecord(result.settings)
            ? result.settings.theme
            : null;
        if (
          savedTheme !== "system" &&
          savedTheme !== "light" &&
          savedTheme !== "dark"
        ) {
          throw new Error("The settings response had an unexpected theme value.");
        }
        if (!themeChangedByUserRef.current && !controller.signal.aborted) {
          setTheme(savedTheme);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setThemeError(
            error instanceof Error
              ? error.message
              : "Theme preference could not be loaded.",
          );
        }
      }
    })();
    return () => controller.abort();
  }, [isAuthenticated]);

  useEffect(() => {
    if (!newChatOpen) return;
    userSearchInputRef.current?.focus();
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setNewChatOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [newChatMode, newChatOpen]);

  useEffect(() => {
    if (
      !newChatOpen ||
      !isAuthenticated ||
      userQuery.trim().length < 2
    ) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Clear obsolete results when search is inactive.
      setUsers([]);
      setUsersStatus("idle");
      setUsersError("");
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setUsersStatus("loading");
      setUsersError("");
      void (async () => {
        try {
          const response = await fetch(
            `/api/users/search?q=${encodeURIComponent(userQuery.trim())}`,
            {
              method: "GET",
              credentials: "same-origin",
              cache: "no-store",
              signal: controller.signal,
            },
          );
          if (!response.ok) {
            throw new Error(await responseError(response, "Users could not be searched."));
          }
          const body: unknown = await response.json();
          if (!isRecord(body) || !Array.isArray(body.users)) {
            throw new Error("The user search response had an unexpected format.");
          }
          const matches = body.users
            .map(parseUser)
            .filter((user): user is UserSearchResult => user !== null);
          if (controller.signal.aborted) return;
          setUsers(matches);
          setUsersStatus("loaded");
        } catch (error) {
          if (controller.signal.aborted) return;
          setUsersError(
            error instanceof Error ? error.message : "Users could not be searched.",
          );
          setUsersStatus("error");
        }
      })();
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [isAuthenticated, newChatMode, newChatOpen, userQuery, userSearchReloadKey]);

  useEffect(() => {
    if (selectedChat) {
      threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight });
    }
  }, [messagesStatus, selectedChat, selectedMessages.length]);

  const visibleChats = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return chats.filter((chat) => {
      const lastMessage = (messagesByChat[chat.id] ?? []).at(-1)?.body ?? "";
      const matchesQuery =
        !normalizedQuery ||
        `${chat.name} ${chat.about} ${lastMessage}`
          .toLocaleLowerCase()
          .includes(normalizedQuery);
      return (
        matchesQuery &&
        (filter === "all" || (filter === "unread" && chat.unreadCount > 0))
      );
    });
  }, [chats, filter, messagesByChat, query]);
  const visibleGroups = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return groups.filter(
      (group) =>
        !normalizedQuery ||
        `${group.name} ${group.about}`.toLocaleLowerCase().includes(normalizedQuery),
    );
  }, [groups, query]);
  const visibleSectionChats =
    section === "groups" ? visibleGroups : visibleChats;

  async function createGroup() {
    const name = groupName.trim();
    if (creatingChatFor || uploadingFile || name.length < 2) return;
    setCreatingChatFor("group");
    setCreateChatError("");
    try {
      const response = await fetch("/api/groups", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          memberIds: selectedGroupMemberIds,
        }),
      });
      if (!response.ok) {
        throw new Error(
          await responseError(response, "The group could not be created."),
        );
      }
      const result: unknown = await response.json();
      const group = isRecord(result) ? result.group : null;
      if (
        !isRecord(group) ||
        typeof group.id !== "string" ||
        typeof group.name !== "string"
      ) {
        throw new Error("The group response had an unexpected format.");
      }
      const summary: ChatSummary = {
        id: group.id,
        name: group.name,
        about: typeof group.description === "string" ? group.description : "",
        avatarUrl: null,
        unreadCount: 0,
        isGroup: true,
      };
      setGroups((current) => [summary, ...current]);
      updateSelectedChatId(summary.id);
      setSection("groups");
      setMessagesStatus("loading");
      setMessageReloadKey((key) => key + 1);
      setMobileConversationOpen(true);
      setDetailsOpen(false);
      setNewChatOpen(false);
      setGroupName("");
      setSelectedGroupMemberIds([]);
      setUserQuery("");
      setUsers([]);
      void fetchChats(undefined, true);
    } catch (error) {
      setCreateChatError(
        error instanceof Error ? error.message : "The group could not be created.",
      );
    } finally {
      setCreatingChatFor(null);
    }
  }

  async function addGroupMember(user: UserSearchResult) {
    if (!selectedChat?.isGroup || creatingChatFor) return;
    setCreatingChatFor(user.id);
    setCreateChatError("");
    try {
      const response = await fetch(
        `/api/groups/${encodeURIComponent(selectedChat.id)}/members`,
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "add", userId: user.id }),
        },
      );
      if (!response.ok) {
        throw new Error(
          await responseError(response, "The group member could not be added."),
        );
      }
      await fetchGroupMembers(selectedChat.id);
      setUserQuery("");
      setUsers([]);
      void fetchChats(undefined, true);
    } catch (error) {
      setCreateChatError(
        error instanceof Error
          ? error.message
          : "The group member could not be added.",
      );
    } finally {
      setCreatingChatFor(null);
    }
  }

  async function updateGroupMember(
    action: "remove" | "promote" | "demote" | "leave",
    userId?: string,
  ) {
    if (!selectedChat?.isGroup || groupActionUserId) return;
    const actionId = userId || "leave";
    setGroupActionUserId(actionId);
    setGroupMembersError("");
    try {
      const response = await fetch(
        `/api/groups/${encodeURIComponent(selectedChat.id)}/members`,
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            action === "leave" ? { action } : { action, userId },
          ),
        },
      );
      if (!response.ok) {
        throw new Error(
          await responseError(response, "Group membership could not be updated."),
        );
      }
      if (action === "leave") {
        setGroups((current) =>
          current.filter((group) => group.id !== selectedChat.id),
        );
        updateSelectedChatId(null);
        setDetailsOpen(false);
        setMobileConversationOpen(false);
        void fetchChats();
      } else {
        await fetchGroupMembers(selectedChat.id);
        void fetchChats(undefined, true);
      }
    } catch (error) {
      setGroupMembersError(
        error instanceof Error
          ? error.message
          : "Group membership could not be updated.",
      );
    } finally {
      setGroupActionUserId("");
    }
  }

  function chooseStatusMedia(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0] ?? null;
    event.currentTarget.value = "";
    if (!file) return;
    if (file.size < 1 || file.size > 25 * 1024 * 1024) {
      setStatusesError("Status photos and videos must be 25 MB or smaller.");
      return;
    }
    if (!/^(image\/(avif|gif|jpeg|png|webp)|video\/(mp4|quicktime|webm))$/.test(file.type)) {
      setStatusesError("Choose a JPG, PNG, GIF, WebP, AVIF, MP4, MOV, or WebM file.");
      return;
    }
    setStatusesError("");
    setStatusMedia(file);
  }

  async function uploadStatusMedia(file: File): Promise<PendingAttachment> {
    const signatureResponse = await fetch("/api/uploads/signature", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mimeType: file.type,
        sizeBytes: file.size,
        fileName: file.name,
      }),
    });
    if (!signatureResponse.ok) {
      throw new Error(
        await responseError(signatureResponse, "Status media upload could not be prepared."),
      );
    }
    const signature: unknown = await signatureResponse.json();
    if (
      !isRecord(signature) ||
      typeof signature.uploadUrl !== "string" ||
      typeof signature.publicId !== "string" ||
      typeof signature.apiKey !== "string" ||
      typeof signature.timestamp !== "number" ||
      typeof signature.signature !== "string" ||
      typeof signature.allowedFormats !== "string"
    ) {
      throw new Error("The upload response had an unexpected format.");
    }

    const formData = new FormData();
    formData.append("file", file);
    formData.append("api_key", signature.apiKey);
    formData.append("timestamp", String(signature.timestamp));
    formData.append("folder", String(signature.folder ?? ""));
    formData.append("public_id", signature.publicId.split("/").pop() ?? "");
    formData.append("type", String(signature.type ?? "authenticated"));
    formData.append("allowed_formats", signature.allowedFormats);
    formData.append("context", `owner_id=${activeUserId}`);
    formData.append("signature", signature.signature);
    const uploadResponse = await fetch(signature.uploadUrl, {
      method: "POST",
      body: formData,
    });
    if (!uploadResponse.ok) {
      throw new Error(await responseError(uploadResponse, "Status media upload failed."));
    }
    const uploaded: unknown = await uploadResponse.json();
    if (!isRecord(uploaded) || uploaded.public_id !== signature.publicId) {
      throw new Error("The uploaded status media could not be verified.");
    }
    return {
      publicId: signature.publicId,
      fileName: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
    };
  }

  async function submitStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = statusDraft.trim();
    if ((!text && !statusMedia) || statusSubmitting) return;
    setStatusSubmitting(true);
    setStatusesError("");
    try {
      const media = statusMedia
        ? await uploadStatusMedia(statusMedia)
        : undefined;
      const response = await fetch("/api/status", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, media, visibility: statusVisibility }),
      });
      if (!response.ok) {
        throw new Error(await responseError(response, "Status could not be created."));
      }
      setStatusDraft("");
      setStatusMedia(null);
      setStatusComposerOpen(false);
      await fetchStatuses();
    } catch (error) {
      setStatusesError(
        error instanceof Error ? error.message : "Status could not be created.",
      );
    } finally {
      setStatusSubmitting(false);
    }
  }

  async function viewStatus(status: StatusSummary) {
    if (status.userId === activeUserId || status.viewedByMe) return;
    setStatusesError("");
    try {
      const response = await fetch(
        `/api/status/${encodeURIComponent(status.id)}/view`,
        {
          method: "POST",
          credentials: "same-origin",
        },
      );
      if (!response.ok) {
        throw new Error(await responseError(response, "Status view could not be recorded."));
      }
      setStatuses((current) =>
        current.map((item) =>
          item.id === status.id ? { ...item, viewedByMe: true } : item,
        ),
      );
      setStatusQueue((current) =>
        current.map((item) =>
          item.id === status.id ? { ...item, viewedByMe: true } : item,
        ),
      );
    } catch (error) {
      setStatusesError(
        error instanceof Error ? error.message : "Status view could not be recorded.",
      );
    }
  }

  function openStatusGroup(group: StatusGroup) {
    const status =
      group.userId === activeUserId
        ? group.latest
        : group.items.find((item) => !item.viewedByMe) ?? group.latest;
    const queue = [...statuses].sort((left, right) =>
      left.createdAt.localeCompare(right.createdAt),
    );
    const index = queue.findIndex((item) => item.id === status.id);
    setStatusQueue(queue);
    setActiveStatusIndex(Math.max(index, 0));
    setActiveStatus(status);
    void viewStatus(status);
  }

  function closeStatusViewer() {
    setActiveStatus(null);
    setStatusQueue([]);
    setActiveStatusIndex(0);
  }

  function stepStatus(direction: -1 | 1) {
    const nextIndex = activeStatusIndex + direction;
    const nextStatus = statusQueue[nextIndex];
    if (!nextStatus) {
      closeStatusViewer();
      return;
    }
    setActiveStatusIndex(nextIndex);
    setActiveStatus(nextStatus);
    void viewStatus(nextStatus);
  }

  function openStatusComposer() {
    setStatusDraft("");
    setStatusMedia(null);
    setStatusesError("");
    setStatusComposerOpen(true);
  }

  async function deleteStatus(statusId: string) {
    setStatusesError("");
    try {
      const response = await fetch("/api/status", {
        method: "DELETE",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ statusId }),
      });
      if (!response.ok) {
        throw new Error(await responseError(response, "Status could not be deleted."));
      }
      setStatuses((current) => current.filter((status) => status.id !== statusId));
      if (activeStatus?.id === statusId) closeStatusViewer();
    } catch (error) {
      setStatusesError(
        error instanceof Error ? error.message : "Status could not be deleted.",
      );
    }
  }

  function openNewChat(mode: "direct" | "group") {
    setNewChatMode(mode);
    setGroupName("");
    setSelectedGroupMemberIds([]);
    setUserQuery("");
    setUsers([]);
    setCreateChatError("");
    setNewChatOpen(true);
  }

  function openMemberSearch() {
    setNewChatMode("add-member");
    setUserQuery("");
    setUsers([]);
    setCreateChatError("");
    setNewChatOpen(true);
  }

  function closeNewChat() {
    setNewChatOpen(false);
    setUserQuery("");
    setUsers([]);
    setCreateChatError("");
    setGroupName("");
    setSelectedGroupMemberIds([]);
  }

  async function startDirectChat(user: UserSearchResult) {
    if (creatingChatFor || uploadingFile) return;
    setCreatingChatFor(user.id);
    setCreateChatError("");
    try {
      const response = await fetch("/api/chats", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id }),
      });
      if (!response.ok) {
        throw new Error(await responseError(response, "The conversation could not be started."));
      }
      const body: unknown = await response.json();
      const chat = isRecord(body) ? parseChatSummary(body.chat) : null;
      if (!chat) throw new Error("The chat response had an unexpected format.");
      setChats((current) => [chat, ...current.filter((item) => item.id !== chat.id)]);
      setPendingAttachments([]);
      setAttachmentError("");
      updateSelectedChatId(chat.id);
      setMessagesStatus("loading");
      setMessageReloadKey((key) => key + 1);
      setDraft("");
      setDetailsOpen(false);
      setMobileConversationOpen(true);
      setSection("chats");
      setFilter("all");
      closeNewChat();
    } catch (error) {
      setCreateChatError(
        error instanceof Error ? error.message : "The conversation could not be started.",
      );
    } finally {
      setCreatingChatFor(null);
    }
  }

  async function sendMessage(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const body = draft.trim();
    if (
      !selectedChat ||
      (!body && pendingAttachments.length === 0) ||
      sending ||
      uploadingFile ||
      recordingVoiceNote ||
      messagesStatus !== "loaded"
    ) return;
    setSending(true);
    setSendError("");
    try {
      const clientId = window.crypto.randomUUID();
      const response = await fetch(
        `/api/chats/${encodeURIComponent(selectedChat.id)}/messages`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clientId,
            body,
            attachments: pendingAttachments,
          }),
        },
      );
      if (!response.ok) {
        throw new Error(await responseError(response, "Message could not be sent."));
      }
      const result: unknown = await response.json();
      const message = isRecord(result) ? parseMessage(result.message) : null;
      if (!message) throw new Error("The message response had an unexpected format.");
      const realtimeFailed =
        isRecord(result) &&
        isRecord(result.realtime) &&
        result.realtime.published === false;
      if (realtimeFailed && body && pendingAttachments.length === 0) {
        const socket = realtimeSocketRef.current;
        if (
          socket?.connected &&
          joinedConversationsRef.current.has(selectedChat.id)
        ) {
          socket.emit(
            "message:send",
            { conversationId: selectedChat.id, clientId, body },
            (acknowledgement: { ok: boolean }) => {
              if (!acknowledgement.ok) setRealtimeStatus("unavailable");
            },
          );
        } else {
          setRealtimeStatus("unavailable");
        }
      }
      if (pendingAttachments.length) {
        setMessagesStatus("loading");
        setMessageReloadKey((key) => key + 1);
      } else {
        setMessagesByChat((current) => {
          const existing = current[selectedChat.id] ?? [];
          return {
            ...current,
            [selectedChat.id]: mergeMessagesById([message], existing),
          };
        });
      }
      setDraft("");
      stopTyping();
      setPendingAttachments([]);
      setEmojiOpen(false);
      setSendError("");
      void fetchChats(undefined, true);
      messageInputRef.current?.focus();
    } catch (error) {
      setSendError(
        error instanceof Error ? error.message : "Message could not be sent.",
      );
    } finally {
      setSending(false);
    }
  }

  async function uploadAttachmentFile(file: File): Promise<PendingAttachment> {
    if (pendingAttachments.length >= 5) {
      throw new Error("A message can include up to 5 attachments.");
    }
    if (file.size < 1 || file.size > 25 * 1024 * 1024) {
      throw new Error("Each attachment must be 25 MB or smaller.");
    }
    if (pendingAttachments.reduce((total, item) => total + item.sizeBytes, 0) + file.size > 25 * 1024 * 1024) {
      throw new Error("Attachments in one message must total no more than 25 MB.");
    }

    setUploadingFile(true);
    setAttachmentError("");
    try {
      const signatureResponse = await fetch("/api/uploads/signature", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mimeType: file.type,
          sizeBytes: file.size,
          fileName: file.name,
        }),
      });
      if (!signatureResponse.ok) {
        throw new Error(
          await responseError(signatureResponse, "Upload could not be prepared."),
        );
      }
      const signature: unknown = await signatureResponse.json();
      if (
        !isRecord(signature) ||
        typeof signature.uploadUrl !== "string" ||
        typeof signature.publicId !== "string" ||
        typeof signature.apiKey !== "string" ||
        typeof signature.timestamp !== "number" ||
        typeof signature.signature !== "string" ||
        typeof signature.allowedFormats !== "string"
      ) {
        throw new Error("The upload response had an unexpected format.");
      }

      const formData = new FormData();
      formData.append("file", file);
      formData.append("api_key", signature.apiKey);
      formData.append("timestamp", String(signature.timestamp));
      formData.append("folder", String(signature.folder ?? ""));
      formData.append("public_id", signature.publicId.split("/").pop() ?? "");
      formData.append("type", String(signature.type ?? "authenticated"));
      formData.append("allowed_formats", signature.allowedFormats);
      formData.append("context", `owner_id=${activeUserId}`);
      formData.append("signature", signature.signature);
      const uploadResponse = await fetch(signature.uploadUrl, {
        method: "POST",
        body: formData,
      });
      if (!uploadResponse.ok) {
        throw new Error(await responseError(uploadResponse, "File upload failed."));
      }
      const uploaded: unknown = await uploadResponse.json();
      if (!isRecord(uploaded) || uploaded.public_id !== signature.publicId) {
        throw new Error("The uploaded file could not be verified.");
      }
      return {
        publicId: signature.publicId as string,
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
      };
    } catch (error) {
      throw new Error(
        error instanceof Error ? error.message : "File upload failed.",
      );
    } finally {
      setUploadingFile(false);
    }
  }

  async function uploadAttachment(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const attachment = await uploadAttachmentFile(file);
      setPendingAttachments((current) => [...current, attachment]);
    } catch (error) {
      setAttachmentError(
        error instanceof Error ? error.message : "File upload failed.",
      );
    }
  }

  function stopVoiceNoteRecording() {
    const recorder = voiceRecorderRef.current;
    if (recorder?.state === "recording") recorder.stop();
    setRecordingVoiceNote(false);
    if (voiceTimerRef.current !== null) {
      window.clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }
  }

  async function startVoiceNoteRecording() {
    if (typeof MediaRecorder === "undefined") {
      setAttachmentError("Voice notes are not supported by this browser.");
      return;
    }
    if (!window.isSecureContext) {
      setAttachmentError("Voice notes require a secure HTTPS connection.");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setAttachmentError("This browser cannot access a microphone for voice notes.");
      return;
    }

    discardVoiceRecordingRef.current = false;
    setAttachmentError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voiceStreamRef.current = stream;
      const mimeType = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg;codecs=opus",
        "audio/ogg",
      ].find((candidate) => MediaRecorder.isTypeSupported(candidate));
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      voiceRecorderRef.current = recorder;
      voiceChunksRef.current = [];
      setVoiceNoteDuration(0);
      recorder.ondataavailable = (event) => {
        if (discardVoiceRecordingRef.current || event.data.size === 0) return;
        const totalBytes = voiceChunksRef.current.reduce(
          (total, chunk) => total + chunk.size,
          event.data.size,
        );
        if (totalBytes > 25 * 1024 * 1024) {
          discardVoiceRecordingRef.current = true;
          setAttachmentError("Voice notes must be 25 MB or smaller. Record a shorter note.");
          stopVoiceNoteRecording();
          return;
        }
        voiceChunksRef.current.push(event.data);
      };
      recorder.onerror = () => {
        discardVoiceRecordingRef.current = true;
        setAttachmentError("Voice note recording failed. Check microphone access and try again.");
        if (recorder.state === "recording") recorder.stop();
      };
      recorder.onstop = () => {
        if (voiceTimerRef.current !== null) {
          window.clearInterval(voiceTimerRef.current);
          voiceTimerRef.current = null;
        }
        stream.getTracks().forEach((track) => track.stop());
        voiceStreamRef.current = null;
        voiceRecorderRef.current = null;
        setRecordingVoiceNote(false);
        setVoiceNoteDuration(0);
        if (discardVoiceRecordingRef.current) {
          voiceChunksRef.current = [];
          return;
        }
        const chunks = voiceChunksRef.current;
        voiceChunksRef.current = [];
        const blobType =
          recorder.mimeType.split(";")[0] ||
          chunks[0]?.type.split(";")[0] ||
          "audio/webm";
        const blob = new Blob(chunks, { type: blobType });
        const extension: Record<string, string> = {
          "audio/mp4": "m4a",
          "audio/ogg": "ogg",
          "audio/webm": "webm",
        };
        const fileExtension = extension[blobType];
        if (!blob.size || !fileExtension) {
          setAttachmentError("This browser produced an unsupported voice note format.");
          return;
        }
        const file = new File(
          [blob],
          `voice-note-${Date.now()}.${fileExtension}`,
          { type: blobType },
        );
        void uploadAttachmentFile(file)
          .then((attachment) => {
            setPendingAttachments((current) => [...current, attachment]);
          })
          .catch((error: unknown) => {
            setAttachmentError(
              error instanceof Error ? error.message : "Voice note upload failed.",
            );
          });
      };
      recorder.start();
      setRecordingVoiceNote(true);
      voiceTimerRef.current = window.setInterval(() => {
        setVoiceNoteDuration((seconds) => seconds + 1);
      }, 1000);
    } catch (error) {
      voiceStreamRef.current?.getTracks().forEach((track) => track.stop());
      voiceStreamRef.current = null;
      voiceRecorderRef.current = null;
      voiceChunksRef.current = [];
      discardVoiceRecordingRef.current = true;
      if (voiceTimerRef.current !== null) {
        window.clearInterval(voiceTimerRef.current);
        voiceTimerRef.current = null;
      }
      setRecordingVoiceNote(false);
      setAttachmentError(
        callErrorMessage(error, "voice", "Voice note recording could not start."),
      );
    }
  }

  async function chooseTheme(value: ThemePreference) {
    themeChangedByUserRef.current = true;
    setTheme(value);
    setThemeMenuOpen(false);
    setThemeError("");
    if (!isAuthenticated) return;
    try {
      const response = await fetch("/api/settings", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme: value }),
      });
      if (!response.ok) {
        throw new Error(await responseError(response, "Theme preference could not be saved."));
      }
    } catch (error) {
      setThemeError(
        error instanceof Error
          ? error.message
          : "Theme preference could not be saved.",
      );
    }
  }

  async function logout() {
    if (logoutLoading) return;
    setLogoutLoading(true);
    setLogoutError("");
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
      if (!response.ok) {
        throw new Error(await responseError(response, "Could not log out."));
      }
      window.location.assign("/login");
    } catch (error) {
      setLogoutError(error instanceof Error ? error.message : "Could not log out.");
      setLogoutLoading(false);
    }
  }

  function chooseChat(chat: ChatSummary) {
    if (uploadingFile) return;
    stopTyping();
    if (chat.id !== selectedChatId) {
      setMessagesStatus("loading");
      setPendingAttachments([]);
      setAttachmentError("");
    } else if (messagesStatus === "error") {
      setMessagesStatus("loading");
      setMessageReloadKey((key) => key + 1);
    }
    updateSelectedChatId(chat.id);
    setTypingUserId("");
    setMobileConversationOpen(true);
    setDraft("");
    setPendingAttachments([]);
    setAttachmentError("");
    setEmojiOpen(false);
    setSendError("");
  }

  function changeSection(nextSection: WorkspaceSection) {
    if (uploadingFile) return;
    stopTyping();
    setSection(nextSection);
    if (nextSection !== "chats") {
      updateSelectedChatId(null);
      setPendingAttachments([]);
      setAttachmentError("");
      setDetailsOpen(false);
      setMobileConversationOpen(false);
    }
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  }

  function updateDraft(value: string) {
    setDraft(value);
    const socket = realtimeSocketRef.current;
    if (!socket?.connected || !selectedChatId) return;
    const conversationId = selectedChatId;
    if (typingConversationRef.current !== conversationId) {
      socket.emit("typing:start", { conversationId });
      typingConversationRef.current = conversationId;
    }
    if (typingTimeoutRef.current !== null) {
      window.clearTimeout(typingTimeoutRef.current);
    }
    typingTimeoutRef.current = window.setTimeout(() => {
      socket.emit("typing:stop", { conversationId });
      typingTimeoutRef.current = null;
      typingConversationRef.current = null;
    }, 1200);
  }

  function stopTyping() {
    const conversationId = typingConversationRef.current;
    const socket = realtimeSocketRef.current;
    if (typingTimeoutRef.current !== null) {
      window.clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    if (conversationId && socket?.connected) {
      socket.emit("typing:stop", { conversationId });
    }
    typingConversationRef.current = null;
  }

    async function flushPendingIceCandidates(peer: RTCPeerConnection) {
      const candidates = pendingIceCandidatesRef.current;
      pendingIceCandidatesRef.current = [];
      for (const candidate of candidates) {
        await peer.addIceCandidate(candidate);
      }
    }

    function createPeerConnection(
      callId: string,
      conversationId: string,
      kind: "voice" | "video"
    ) {
      const peer = new RTCPeerConnection({
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }]
      });
      peerConnectionRef.current = peer;
      currentCallIdRef.current = callId;
      peer.onicecandidate = (event) => {
        if (peerConnectionRef.current !== peer) return;
        if (event.candidate) {
          const socket = realtimeSocketRef.current;
          if (!socket?.connected) {
            setCallError("The live connection was lost during the call.");
            return;
          }
          socket.emit("call:ice", {
            conversationId,
            callId,
            kind,
            candidate: event.candidate.toJSON()
          });
        }
      };
      peer.onconnectionstatechange = () => {
        if (peerConnectionRef.current !== peer) return;
        setCallConnectionState(peer.connectionState);
        if (
          (peer.connectionState === "connected" ||
            peer.connectionState === "failed") &&
          callAnswerTimeoutRef.current !== null
        ) {
          window.clearTimeout(callAnswerTimeoutRef.current);
          callAnswerTimeoutRef.current = null;
        }
        if (peer.connectionState === "failed") {
          setCallError(
            "The call could not connect. Check both devices and network access; some networks require a TURN relay.",
          );
        }
      };
      peer.ontrack = (event) => {
        if (peerConnectionRef.current !== peer) return;
        const remoteStream = remoteStreamRef.current ?? new MediaStream();
        if (!remoteStream.getTracks().some((track) => track.id === event.track.id)) {
          remoteStream.addTrack(event.track);
        }
        remoteStreamRef.current = remoteStream;
        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = remoteStream;
          void remoteAudioRef.current.play()
            .then(() => setRemotePlaybackBlocked(false))
            .catch(() => setRemotePlaybackBlocked(true));
        }
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = remoteStream;
          void remoteVideoRef.current.play()
            .then(() => remoteAudioRef.current?.play())
            .then(() => setRemotePlaybackBlocked(false))
            .catch(() => setRemotePlaybackBlocked(true));
        }
      };
      setCallConnectionState("connecting");
      return peer;
    }

    async function startCall(kind: "voice" | "video") {
      if (!selectedChat) {
        setCallError("Open a conversation before starting a call.");
        return;
      }
      if (selectedChat.isGroup) {
        setCallError("Voice and video calls are only available in direct conversations.");
        return;
      }
      if (activeCall || incomingCall) {
        setCallError("End the current call before starting another.");
        return;
      }
      if (callStartingRef.current) {
        setCallError("Call setup is already in progress.");
        return;
      }
      const socket = realtimeSocketRef.current;
      if (!socket?.connected) {
        setCallError("Live calling is unavailable while the connection is reconnecting.");
        return;
      }
      if (!window.isSecureContext) {
        setCallError("Voice and video calls require a secure HTTPS connection.");
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setCallError("This browser cannot access a microphone or camera for calls.");
        return;
      }
      callStartingRef.current = true;
      setCallStarting(true);
      setCallError("");
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
          },
          video:
            kind === "video"
              ? {
                  width: { ideal: 1280 },
                  height: { ideal: 720 },
                  facingMode: { ideal: "user" }
                }
              : false
        });
        if (!socket.connected) {
          stream.getTracks().forEach((track) => track.stop());
          throw new Error("The live connection was lost. Reconnect and try again.");
        }
        localStreamRef.current = stream;
        remoteStreamRef.current = null;
        setMicrophoneEnabled(true);
        setCameraEnabled(kind === "video");
        const callId = crypto.randomUUID();
        const call = { callId, conversationId: selectedChat.id, kind, incoming: false };
        setActiveCall(call);
        pendingIceCandidatesRef.current = [];
        const peer = createPeerConnection(callId, selectedChat.id, kind);
        stream.getTracks().forEach((track) => peer.addTrack(track, stream));
        const offer = await peer.createOffer();
        await peer.setLocalDescription(offer);
        if (!socket.connected) {
          throw new Error("The live connection was lost. Reconnect and try again.");
        }
        const acknowledgement = await new Promise<{
          ok: boolean;
          error?: string;
        }>((resolve, reject) => {
          const timeout = window.setTimeout(() => {
            reject(new Error("The call request timed out. Check the live connection and try again."));
          }, 8000);
          socket.emit(
            "call:offer",
            {
              conversationId: selectedChat.id,
              callId,
              kind,
              sdp: offer.sdp
            },
            (result: { ok: boolean; error?: string }) => {
              window.clearTimeout(timeout);
              resolve(result);
            },
          );
        });
        if (!acknowledgement.ok) {
          throw new Error(
            acknowledgement.error || "The call could not be delivered.",
          );
        }
        if (peer.connectionState !== "connected") {
          callAnswerTimeoutRef.current = window.setTimeout(() => {
            if (currentCallIdRef.current !== callId) return;
            socket.emit("call:end", {
              conversationId: selectedChat.id,
              callId,
              kind
            });
            endCall(false);
            setCallError(
              "No answer or media connection yet. Make sure the other person accepts the call; some networks require TURN.",
            );
          }, 45_000);
        }
      } catch (error) {
        endCall(false);
        setCallError(callErrorMessage(error, kind, "The call could not start."));
      } finally {
        callStartingRef.current = false;
        setCallStarting(false);
      }
    }

    async function acceptCall() {
      if (!incomingCall || callStartingRef.current) return;
      const call = incomingCall;
      const socket = realtimeSocketRef.current;
      if (!socket?.connected) {
        setCallError("Live calling is unavailable while the connection is reconnecting.");
        return;
      }
      if (!window.isSecureContext) {
        setCallError("Voice and video calls require a secure HTTPS connection.");
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setCallError("This browser cannot access a microphone or camera for calls.");
        return;
      }
      if (!call.sdp) {
        setCallError("The call request is incomplete. Ask the caller to try again.");
        return;
      }
      callStartingRef.current = true;
      setCallStarting(true);
      setCallError("");
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
          },
          video:
            call.kind === "video"
              ? {
                  width: { ideal: 1280 },
                  height: { ideal: 720 },
                  facingMode: { ideal: "user" }
                }
              : false
        });
        if (!socket.connected) {
          stream.getTracks().forEach((track) => track.stop());
          throw new Error("The live connection was lost. Reconnect and try again.");
        }
        localStreamRef.current = stream;
        remoteStreamRef.current = null;
        setMicrophoneEnabled(true);
        setCameraEnabled(call.kind === "video");
        const peer = createPeerConnection(call.callId, call.conversationId, call.kind);
        stream.getTracks().forEach((track) => peer.addTrack(track, stream));
        await peer.setRemoteDescription({ type: "offer", sdp: call.sdp });
        await flushPendingIceCandidates(peer);
        const answer = await peer.createAnswer();
        await peer.setLocalDescription(answer);
        if (!socket.connected) {
          throw new Error("The live connection was lost. Reconnect and try again.");
        }
        socket.emit("call:answer", {
          conversationId: call.conversationId,
          callId: call.callId,
          kind: call.kind,
          sdp: answer.sdp
        });
        setActiveCall({ ...call, incoming: true });
        setIncomingCall(null);
      } catch (error) {
        endCall(false);
        currentCallIdRef.current = call.callId;
        setIncomingCall(call);
        setCallError(callErrorMessage(error, call.kind, "The call could not be accepted."));
      } finally {
        callStartingRef.current = false;
        setCallStarting(false);
      }
    }

    function toggleCallMicrophone() {
      const track = localStreamRef.current?.getAudioTracks()[0];
      if (!track) return;
      track.enabled = !track.enabled;
      setMicrophoneEnabled(track.enabled);
    }

    function toggleCallCamera() {
      const track = localStreamRef.current?.getVideoTracks()[0];
      if (!track) return;
      track.enabled = !track.enabled;
      setCameraEnabled(track.enabled);
    }

    function endCall(sendSignal = true) {
      const call = activeCall ?? incomingCall;
      if (callAnswerTimeoutRef.current !== null) {
        window.clearTimeout(callAnswerTimeoutRef.current);
        callAnswerTimeoutRef.current = null;
      }
      if (sendSignal && call) {
        realtimeSocketRef.current?.emit("call:end", {
          conversationId: call.conversationId,
          callId: call.callId,
          kind: call.kind
        });
      }
      peerConnectionRef.current?.close();
      peerConnectionRef.current = null;
      localStreamRef.current?.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
      remoteStreamRef.current = null;
      currentCallIdRef.current = null;
      pendingIceCandidatesRef.current = [];
      if (localVideoRef.current) localVideoRef.current.srcObject = null;
      if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
      if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;
      setActiveCall(null);
      setIncomingCall(null);
      setRemotePlaybackBlocked(false);
      setCallConnectionState("new");
      setMicrophoneEnabled(true);
      setCameraEnabled(true);
      setCallError("");
    }

  const statusesByUser = new Map<string, StatusSummary[]>();
  for (const status of statuses) {
    const group = statusesByUser.get(status.userId) ?? [];
    group.push(status);
    statusesByUser.set(status.userId, group);
  }
  const statusGroups: StatusGroup[] = [...statusesByUser.values()]
    .map((items) => {
      const orderedItems = items.slice().sort((left, right) =>
        left.createdAt.localeCompare(right.createdAt),
      );
      const latest = orderedItems[orderedItems.length - 1];
      return {
        userId: latest.userId,
        fullName: latest.fullName,
        photoUrl: latest.photoUrl,
        items: orderedItems,
        latest,
        hasUnviewed: orderedItems.some((item) => !item.viewedByMe),
      };
    })
    .sort((left, right) =>
      right.latest.createdAt.localeCompare(left.latest.createdAt),
    );
  const ownStatus = statusGroups.find((group) => group.userId === activeUserId);
  const recentStatuses = statusGroups.filter(
    (group) => group.userId !== activeUserId && group.hasUnviewed,
  );
  const viewedStatuses = statusGroups.filter(
    (group) => group.userId !== activeUserId && !group.hasUnviewed,
  );
  const callConversationId = activeCall?.conversationId ?? incomingCall?.conversationId;
  const callConversation = chats.find((chat) => chat.id === callConversationId);
  const callKind = activeCall?.kind ?? incomingCall?.kind;
  const callStatusLabel = incomingCall
    ? `Incoming ${incomingCall.kind} call`
    : callConnectionState === "connected"
      ? "Connected"
      : callConnectionState === "failed"
        ? "Connection failed"
        : callConnectionState === "disconnected"
          ? "Connection interrupted"
          : activeCall && !activeCall.incoming
            ? "Calling…"
            : "Connecting…";
  const navItems = [
    { key: "chats" as const, label: "Chats", icon: MessageCircle },
    { key: "updates" as const, label: "Status", icon: CircleDashed },
    { key: "groups" as const, label: "Groups", icon: Users },
  ];
  const selectedThemeIcon =
    theme === "dark" ? <Moon /> : theme === "light" ? <Sun /> : <Settings />;

  return (
    <div className={styles.workspaceFrame} data-theme={theme}>
      <div
        className={`${styles.workspace} ${detailsOpen ? styles.withDetails : ""} ${
          mobileConversationOpen ? styles.showConversation : ""
        }`}
        data-theme={theme}
      >
      <aside className={styles.sidebar} aria-label="Main navigation">
        <div className={styles.brand}>
          <span className={styles.brandLogo} aria-hidden="true">
            <svg viewBox="0 0 44 44">
              <path d="M31 13.5a12.5 12.5 0 1 0 0 17" />
            </svg>
          </span>
          <span>Connectify</span>
        </div>
        <nav className={styles.sideNav} aria-label="Workspace sections">
          {navItems.map(({ key, label, icon: Icon }) => (
            <button
              className={`${styles.navItem} ${
                section === key ? styles.navItemActive : ""
              }`}
              type="button"
              key={key}
              aria-label={label}
              title={label}
              onClick={() => changeSection(key)}
              aria-current={section === key ? "page" : undefined}
            >
              <Icon aria-hidden="true" />
              <span>{label}</span>
              {key === "chats" && chats.some((chat) => chat.unreadCount > 0) && (
                <span className={styles.navBadge} aria-label="Unread messages">
                  {chats.reduce((total, chat) => total + chat.unreadCount, 0)}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className={styles.sidebarBottom}>
          <div className={styles.themeControl}>
            <button
              className={styles.themeButton}
              type="button"
              aria-label="Appearance"
              title="Appearance"
              aria-haspopup="menu"
              aria-expanded={themeMenuOpen}
              onClick={() => setThemeMenuOpen((open) => !open)}
            >
              {selectedThemeIcon}
              <span>Appearance</span>
              <ChevronDown aria-hidden="true" />
            </button>
            {themeMenuOpen && (
              <div className={styles.themeMenu} role="menu" aria-label="Appearance">
                {(
                  [
                    ["system", "System", <Settings key="system-icon" />],
                    ["light", "Light", <Sun key="light-icon" />],
                    ["dark", "Dark", <Moon key="dark-icon" />],
                  ] as const
                ).map(([value, label, Icon]) => (
                  <button
                    className={theme === value ? styles.menuSelected : ""}
                    type="button"
                    role="menuitemradio"
                    aria-checked={theme === value}
                    key={value}
                    onClick={() => void chooseTheme(value)}
                  >
                    {Icon}
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <PwaInstallPrompt placement="sidebar" />
          {isAuthenticated && (
            <nav className={styles.sidebarAccountNav} aria-label="Account">
              <Link className={styles.sidebarAccountLink} href="/profile" aria-label="Profile" title="Profile">
                <UserRound aria-hidden="true" />
                <span>Profile</span>
              </Link>
              <Link className={styles.sidebarAccountLink} href="/settings" aria-label="Settings" title="Settings">
                <Settings aria-hidden="true" />
                <span>Settings</span>
              </Link>
            </nav>
          )}
          <div className={styles.account}>
            <span className={styles.accountAvatar} aria-hidden="true">
              {isAuthenticated && userName ? initials(userName) : "G"}
            </span>
            <span className={styles.accountText}>
              <strong>
                {isAuthenticated ? userName || "Your account" : "Guest preview"}
              </strong>
              <small>{isAuthenticated ? "Signed in" : "Not signed in"}</small>
            </span>
            {isAuthenticated ? (
              <button
                className={styles.accountAction}
                type="button"
                aria-label={logoutLoading ? "Logging out" : "Log out"}
                title={logoutLoading ? "Logging out" : "Log out"}
                onClick={() => void logout()}
                disabled={logoutLoading}
              >
                <LogOut aria-hidden="true" />
              </button>
            ) : (
              <a className={styles.accountAction} href="/login" aria-label="Log in" title="Log in">
                <LogIn aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      </aside>

      <section className={styles.chatList} aria-label="Chats">
        <header className={styles.listHeader}>
          <div className={styles.listHeading}>
            <div>
              <h1>
                {section === "chats"
                  ? "Connectify"
                  : section === "updates"
                    ? "Status"
                    : "Groups"}
              </h1>
            </div>
            {section !== "updates" && isAuthenticated && (
              <button
                className={styles.iconButton}
                type="button"
                disabled={uploadingFile}
                aria-label={section === "groups" ? "Create a group" : "Start a new chat"}
                title={section === "groups" ? "Create a group conversation" : "Search for a Connectify account"}
                onClick={() => openNewChat(section === "groups" ? "group" : "direct")}
              >
                <MessageSquarePlus aria-hidden="true" />
              </button>
            )}
          </div>
          {section !== "updates" && (
            <>
              <div className={styles.searchBox}>
                <Search aria-hidden="true" />
                <label className={styles.srOnly} htmlFor="chat-search">
                  Search {section === "groups" ? "groups" : "conversations"}
                </label>
                <input
                  id="chat-search"
                  type="search"
                  placeholder={section === "groups" ? "Search groups" : "Search conversations"}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
                {query && (
                  <button
                    className={styles.searchClear}
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setQuery("")}
                  >
                    <X aria-hidden="true" />
                  </button>
                )}
              </div>
              {section === "chats" && <div className={styles.filters} aria-label="Filter chats">
                {(
                  [
                    ["all", "All"],
                    ["unread", "Unread"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={filter === key ? styles.filterActive : ""}
                    aria-pressed={filter === key}
                    onClick={() => setFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>}
            </>
          )}
        </header>

        {section !== "updates" ? (
          <>
          {section === "chats" && isAuthenticated && (
            <section className={styles.statusStrip} aria-label="Recent statuses">
              <div className={styles.statusStripHeading}>
                <strong>Status</strong>
                <button type="button" onClick={() => changeSection("updates")}>
                  See all
                </button>
              </div>
              <div className={styles.statusStripItems}>
                <button
                  type="button"
                  className={styles.statusStripItem}
                  onClick={() => {
                    if (ownStatus) {
                      openStatusGroup(ownStatus);
                    } else {
                      changeSection("updates");
                      openStatusComposer();
                    }
                  }}
                >
                  <span className={`${styles.statusStripAvatar} ${styles.statusStripOwn}`}>
                    {ownStatus?.photoUrl ? (
                      <img src={ownStatus.photoUrl} alt="" />
                    ) : (
                      initials(userName || "You")
                    )}
                    <span className={styles.statusStripAdd}><Plus aria-hidden="true" /></span>
                  </span>
                  <span>My status</span>
                </button>
                {recentStatuses.map((group) => (
                  <button
                    type="button"
                    className={styles.statusStripItem}
                    key={group.userId}
                    onClick={() => openStatusGroup(group)}
                  >
                    <span
                      className={`${styles.statusStripAvatar} ${
                        group.hasUnviewed
                          ? styles.statusStripUnread
                          : styles.statusStripViewed
                      }`}
                    >
                      {group.photoUrl ? (
                        <img src={group.photoUrl} alt="" />
                      ) : (
                        initials(group.fullName)
                      )}
                    </span>
                    <span>{group.fullName}</span>
                  </button>
                ))}
              </div>
            </section>
          )}
          <div className={styles.chatRows}>
            {chatsStatus === "loading" && (
              <div className={styles.listStatus} role="status">
                Loading conversations…
              </div>
            )}
            {chatsStatus === "error" && (
              <div className={styles.listStatus} role="alert">
                <h2>Couldn&apos;t load your chats</h2>
                <p>{chatsError}</p>
                <button
                  className={styles.secondaryButton}
                  type="button"
                  onClick={() => void fetchChats()}
                >
                  Try again
                </button>
              </div>
            )}
            {chatsStatus === "loaded" &&
              visibleSectionChats.map((chat) => {
                const lastMessage = (messagesByChat[chat.id] ?? []).at(-1);
              const hasLoadedMessages =
                chat.id === selectedChatId && messagesStatus === "loaded";
                return (
                  <button
                    type="button"
                    className={`${styles.chatRow} ${
                      selectedChatId === chat.id ? styles.chatRowActive : ""
                    }`}
                    key={chat.id}
                    onClick={() => chooseChat(chat)}
                  >
                    <span className={styles.avatar}>
                      {chat.avatarUrl ? (
                        <img src={chat.avatarUrl} alt="" />
                      ) : (
                        initials(chat.name)
                      )}
                    </span>
                    <span className={styles.chatRowContent}>
                      <strong>{chat.name}</strong>
                      <span>
                        {lastMessage?.body ??
                          (hasLoadedMessages
                            ? "No messages yet"
                            : "Open to view messages")}
                      </span>
                    </span>
                    <span className={styles.chatRowMeta}>
                      {lastMessage && <time>{timeLabel(lastMessage.createdAt)}</time>}
                      {chat.unreadCount > 0 && (
                        <span className={styles.unreadBadge}>
                          {chat.unreadCount}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            {(chatsStatus === "loaded" || chatsStatus === "idle") &&
              visibleSectionChats.length === 0 && (
              <div className={styles.listEmpty}>
                <span className={styles.emptyIcon}>
                  {query ? <Search aria-hidden="true" /> : section === "groups" ? <Users aria-hidden="true" /> : <MessageCircle aria-hidden="true" />}
                </span>
                <h2>
                  {section === "groups"
                    ? query
                      ? "No matching groups"
                      : "No groups yet"
                    : query
                    ? "No matching conversations"
                    : filter === "unread"
                      ? "No unread chats"
                      : "No conversations yet"}
                </h2>
                <p>
                  {section === "groups"
                    ? isAuthenticated
                      ? "Create a group and invite Connectify accounts."
                      : "Sign in to load your groups."
                    : query
                    ? "Try a different search."
                    : isAuthenticated
                      ? "Search for a Connectify account to start a conversation."
                      : "Sign in to load your conversations."}
                </p>
                {!isAuthenticated ? (
                  <a className={styles.primaryButton} href="/login">
                    Log in to Connectify
                  </a>
                ) : section === "groups" && !query ? (
                  <button
                    type="button"
                    className={styles.primaryButton}
                    disabled={uploadingFile}
                    onClick={() => openNewChat("group")}
                  >
                    <Plus aria-hidden="true" />
                    Create a group
                  </button>
                ) : filter === "all" && !query ? (
                  <button
                    type="button"
                    className={styles.primaryButton}
                    disabled={uploadingFile}
                    onClick={() => openNewChat("direct")}
                  >
                    <Plus aria-hidden="true" />
                    Find someone to chat
                  </button>
                ) : query ? (
                  <button
                    className={styles.textButton}
                    type="button"
                    onClick={() => setQuery("")}
                  >
                    Clear search
                  </button>
                ) : null}
              </div>
            )}
          </div>
          </>
        ) : (
          <div className={styles.statusWorkspace}>
            {statusesError && (
              <div className={styles.statusListError} role="alert">
                <span>{statusesError}</span>
                <button
                  className={styles.textButton}
                  type="button"
                  onClick={() => void fetchStatuses()}
                >
                  Try again
                </button>
              </div>
            )}
            <div className={styles.statusListScroll}>
              {statusesStatus === "loading" && (
                <p className={styles.statusEmpty} role="status">Loading statuses…</p>
              )}
              {isAuthenticated ? (
                <>
                  <section className={styles.statusSection} aria-labelledby="my-status-heading">
                    <h2 className={styles.statusSectionHeading} id="my-status-heading">
                      My status
                    </h2>
                    <div className={styles.statusMyRow}>
                      <button
                        className={styles.statusEntry}
                        type="button"
                        onClick={() =>
                          ownStatus ? openStatusGroup(ownStatus) : openStatusComposer()
                        }
                      >
                        <span
                          className={`${styles.statusAvatarRing} ${
                            ownStatus ? styles.statusRingViewed : ""
                          }`}
                        >
                          <span className={styles.statusAvatar}>
                            {ownStatus?.photoUrl ? (
                              <img src={ownStatus.photoUrl} alt="" />
                            ) : (
                              initials(userName || "You")
                            )}
                          </span>
                        </span>
                        <span className={styles.statusEntryCopy}>
                          <strong>My status</strong>
                          <small>
                            {ownStatus
                              ? `Updated ${timeLabel(ownStatus.latest.createdAt)}`
                              : "Tap to add a status update"}
                          </small>
                        </span>
                      </button>
                      <button
                        className={styles.statusAddButton}
                        type="button"
                        aria-label="Add a status update"
                        onClick={openStatusComposer}
                      >
                        <Plus aria-hidden="true" />
                      </button>
                    </div>
                  </section>
                  <section className={styles.statusSection} aria-labelledby="recent-status-heading">
                    <h2 className={styles.statusSectionHeading} id="recent-status-heading">
                      Recent updates
                    </h2>
                    {statusesStatus === "loaded" && recentStatuses.length === 0 && (
                      <p className={styles.statusEmpty}>No new updates.</p>
                    )}
                    <div className={styles.statusGroupList}>
                      {recentStatuses.map((group) => (
                        <button
                          className={styles.statusEntry}
                          type="button"
                          key={group.userId}
                          aria-label={`View ${group.fullName}'s status updates`}
                          onClick={() => openStatusGroup(group)}
                        >
                          <span
                            className={`${styles.statusAvatarRing} ${styles.statusRingUnread}`}
                          >
                            <span className={styles.statusAvatar}>
                              {group.photoUrl ? (
                                <img src={group.photoUrl} alt="" />
                              ) : (
                                initials(group.fullName)
                              )}
                            </span>
                          </span>
                          <span className={styles.statusEntryCopy}>
                            <strong>{group.fullName}</strong>
                            <small>
                              {group.items.length > 1
                                ? `${group.items.length} updates · `
                                : ""}
                              {timeLabel(group.latest.createdAt)}
                            </small>
                          </span>
                        </button>
                      ))}
                    </div>
                  </section>
                  {viewedStatuses.length > 0 && (
                    <section
                      className={styles.statusSection}
                      aria-labelledby="viewed-status-heading"
                    >
                      <h2 className={styles.statusSectionHeading} id="viewed-status-heading">
                        Viewed updates
                      </h2>
                      <div className={styles.statusGroupList}>
                        {viewedStatuses.map((group) => (
                          <button
                            className={styles.statusEntry}
                            type="button"
                            key={group.userId}
                            aria-label={`View ${group.fullName}'s status updates`}
                            onClick={() => openStatusGroup(group)}
                          >
                            <span
                              className={`${styles.statusAvatarRing} ${styles.statusRingViewed}`}
                            >
                              <span className={styles.statusAvatar}>
                                {group.photoUrl ? (
                                  <img src={group.photoUrl} alt="" />
                                ) : (
                                  initials(group.fullName)
                                )}
                              </span>
                            </span>
                            <span className={styles.statusEntryCopy}>
                              <strong>{group.fullName}</strong>
                              <small>
                                {group.items.length > 1
                                  ? `${group.items.length} updates · `
                                  : ""}
                                {timeLabel(group.latest.createdAt)}
                              </small>
                            </span>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}
                  {statusesStatus === "loaded" && statuses.length === 0 && (
                    <p className={styles.statusExpiryNote}>
                      Status updates disappear after 24 hours.
                    </p>
                  )}
                </>
              ) : (
                <p className={styles.statusEmpty}>Sign in to view and share statuses.</p>
              )}
            </div>
          </div>
        )}
      </section>

      <main className={styles.conversation} aria-label="Conversation">
        {selectedChat && section !== "updates" ? (
          <>
            <header className={styles.conversationHeader}>
              <button
                className={`${styles.iconButton} ${styles.mobileBack}`}
                type="button"
                aria-label="Back to chats"
                onClick={() => {
                  setMobileConversationOpen(false);
                  setDetailsOpen(false);
                }}
              >
                <ArrowLeft aria-hidden="true" />
              </button>
              <button
                className={styles.conversationPerson}
                type="button"
                onClick={() => setDetailsOpen((open) => !open)}
                aria-label={`View ${selectedChat.name}'s contact details`}
              >
                <span className={`${styles.avatar} ${styles.headerAvatar}`}>
                  {selectedChat.avatarUrl ? (
                    <img src={selectedChat.avatarUrl} alt="" />
                  ) : (
                    initials(selectedChat.name)
                  )}
                </span>
                <span className={styles.personText}>
                  <strong>{selectedChat.name}</strong>
                  <small>
                    {selectedChat.isGroup ? "Group conversation" : "Connectify conversation"}
                  </small>
                </span>
              </button>
              <div className={styles.conversationActions}>
                <button
                  className={styles.iconButton}
                  type="button"
                  aria-label="Start voice call"
                  title={
                    selectedChat.isGroup
                      ? "Calls are only available in direct chats"
                      : realtimeStatus !== "connected"
                        ? "Try again when the live connection is ready"
                        : "Start voice call"
                  }
                  disabled={
                    selectedChat.isGroup ||
                    activeCall !== null ||
                    incomingCall !== null ||
                    callStarting
                  }
                  onClick={() => void startCall("voice")}
                >
                  <Phone aria-hidden="true" />
                </button>
                <button
                  className={styles.iconButton}
                  type="button"
                  aria-label="Start video call"
                  title={
                    selectedChat.isGroup
                      ? "Calls are only available in direct chats"
                      : realtimeStatus !== "connected"
                        ? "Try again when the live connection is ready"
                        : "Start video call"
                  }
                  disabled={
                    selectedChat.isGroup ||
                    activeCall !== null ||
                    incomingCall !== null ||
                    callStarting
                  }
                  onClick={() => void startCall("video")}
                >
                  <Video aria-hidden="true" />
                </button>
                <button
                  className={styles.iconButton}
                  type="button"
                  aria-label={detailsOpen ? "Close contact details" : "Open contact details"}
                  aria-expanded={detailsOpen}
                  onClick={() => setDetailsOpen((open) => !open)}
                >
                  <Info aria-hidden="true" />
                </button>
                <button
                  className={styles.iconButton}
                  type="button"
                  aria-label="More conversation options unavailable"
                  title="More options are unavailable"
                  disabled
                >
                  <MoreHorizontal aria-hidden="true" />
                </button>
              </div>
            </header>

            <div className={styles.thread} ref={threadRef} aria-live="polite">
              {realtimeStatus !== "connected" && isAuthenticated && (
                <p className={styles.realtimeNotice} role="status">
                  Live updates are reconnecting. Messages remain saved to your account.
                </p>
              )}
              {callError && !activeCall && !incomingCall && (
                <p className={styles.dialogError} role="alert">{callError}</p>
              )}
              {callStarting && !activeCall && !incomingCall && (
                <p className={styles.typingNotice} role="status">
                  Starting call and waiting for microphone access…
                </p>
              )}
              {typingUserId && (
                <p className={styles.typingNotice} role="status">
                  {selectedChat.name} is typing…
                </p>
              )}
              {messagesStatus === "loading" && (
                <div className={styles.threadStatus} role="status">
                  Loading messages…
                </div>
              )}
              {messagesStatus === "error" && (
                <div className={styles.threadStatus} role="alert">
                  <h2>Couldn&apos;t load messages</h2>
                  <p>{messagesError}</p>
                  <button
                    className={styles.secondaryButton}
                    type="button"
                    onClick={() => setMessageReloadKey((key) => key + 1)}
                  >
                    Try again
                  </button>
                </div>
              )}
              {messagesStatus === "loaded" && selectedMessages.length === 0 && (
                <div className={styles.threadEmpty}>
                  <span className={styles.avatar}>
                    {selectedChat.avatarUrl ? (
                      <img src={selectedChat.avatarUrl} alt="" />
                    ) : (
                      initials(selectedChat.name)
                    )}
                  </span>
                  <h2>No messages yet</h2>
                  <p>Send a message to start this conversation.</p>
                </div>
              )}
              {messagesStatus === "loaded" && selectedMessages.length > 0 && (
                <div className={styles.messageStack}>
                  {selectedMessages.map((message) => (
                    <article
                      className={`${styles.messageBubble} ${
                        activeUserId && message.senderId === activeUserId
                          ? styles.ownMessage
                          : styles.otherMessage
                      }`}
                      key={message.id}
                    >
                      {message.body && <p>{message.body}</p>}
                      {message.attachments.map((attachment, index) =>
                        attachment.mimeType.startsWith("audio/") && attachment.downloadUrl ? (
                          <audio
                            className={styles.voiceNotePlayer}
                            key={attachment.id ?? `${attachment.fileName}-${index}`}
                            src={`${attachment.downloadUrl}?inline=1`}
                            controls
                            preload="metadata"
                            aria-label={`Voice note from ${message.senderId === activeUserId ? "you" : selectedChat.name}`}
                          />
                        ) : (
                          <a
                            className={styles.messageAttachment}
                            key={attachment.id ?? `${attachment.fileName}-${index}`}
                            href={attachment.downloadUrl}
                            target="_blank"
                            rel="noreferrer"
                            download={attachment.fileName}
                          >
                            <Paperclip aria-hidden="true" />
                            <span>
                              <strong>{attachment.fileName}</strong>
                              <small>{formatFileSize(attachment.sizeBytes)}</small>
                            </span>
                          </a>
                        ),
                      )}
                      {!message.body && message.attachments.length === 0 && (
                        <p className={styles.deletedMessage}>This message was deleted.</p>
                      )}
                      <span className={styles.messageTime}>
                        {timeLabel(message.createdAt)}
                        {activeUserId && message.senderId === activeUserId && (
                          <CheckCheck
                            aria-label={
                              message.receipts.some((receipt) => receipt.readAt)
                                ? "Read"
                                : message.receipts.some((receipt) => receipt.deliveredAt)
                                  ? "Delivered"
                                  : "Sent"
                            }
                          />
                        )}
                      </span>
                    </article>
                  ))}
                </div>
              )}
            </div>

            {sendError && (
              <p className={styles.inlineError} role="alert">
                {sendError}
              </p>
            )}
            <form className={styles.composer} onSubmit={(event) => void sendMessage(event)}>
              <input
                ref={attachmentInputRef}
                className={styles.srOnly}
                type="file"
                aria-label="Choose an attachment"
                onChange={(event) => void uploadAttachment(event)}
                disabled={messagesStatus !== "loaded" || uploadingFile || sending || recordingVoiceNote}
              />
              {recordingVoiceNote && (
                <span className={styles.recordingStatus} role="status">
                  Recording voice note · {String(Math.floor(voiceNoteDuration / 60)).padStart(2, "0")}:
                  {String(voiceNoteDuration % 60).padStart(2, "0")} · Stop to attach
                </span>
              )}
              {(pendingAttachments.length > 0 || attachmentError || uploadingFile) && (
                <div className={styles.attachmentQueue} aria-live="polite">
                  {pendingAttachments.some((attachment) =>
                    attachment.mimeType.startsWith("audio/"),
                  ) && !recordingVoiceNote && (
                    <span className={styles.voiceNoteReady} role="status">
                      Voice note ready. Press Send to send it.
                    </span>
                  )}
                  {pendingAttachments.map((attachment, index) => (
                    <div className={styles.attachmentChip} key={`${attachment.publicId}-${index}`}>
                      <span>{attachment.fileName} · {formatFileSize(attachment.sizeBytes)}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${attachment.fileName}`}
                        onClick={() => setPendingAttachments((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                      >
                        <X aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                  {uploadingFile && <span role="status">Uploading attachment…</span>}
                  {attachmentError && <span className={styles.inlineError} role="alert">{attachmentError}</span>}
                </div>
              )}
              <div className={styles.composerRow}>
                <button
                  className={styles.iconButton}
                  type="button"
                  aria-label="Attach a file"
                  title="Attach a file"
                  onClick={() => attachmentInputRef.current?.click()}
                  disabled={messagesStatus !== "loaded" || uploadingFile || sending || recordingVoiceNote || pendingAttachments.length >= 5}
                >
                  <Paperclip aria-hidden="true" />
                </button>
                <div className={styles.composerField}>
                  <input
                    ref={messageInputRef}
                    value={draft}
                    onChange={(event) => updateDraft(event.target.value)}
                    onKeyDown={handleComposerKeyDown}
                    placeholder="Type a message"
                    aria-label="Message"
                    maxLength={4000}
                    disabled={messagesStatus !== "loaded" || sending || recordingVoiceNote}
                  />
                  <div className={styles.emojiWrap}>
                    <button
                      className={styles.iconButton}
                      type="button"
                      aria-label="Choose an emoji"
                      aria-expanded={emojiOpen}
                      onClick={() => setEmojiOpen((open) => !open)}
                      disabled={messagesStatus !== "loaded" || sending || recordingVoiceNote}
                    >
                      <Smile aria-hidden="true" />
                    </button>
                    {emojiOpen && (
                      <div className={styles.emojiPicker} role="group" aria-label="Emoji picker">
                        {EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            aria-label={`Insert ${emoji}`}
                            onClick={() => {
                              setDraft((current) => `${current}${emoji}`);
                              messageInputRef.current?.focus();
                            }}
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  className={`${styles.iconButton} ${recordingVoiceNote ? styles.recordingButton : ""}`}
                  type="button"
                  aria-label={recordingVoiceNote ? "Stop voice note recording" : "Record voice note"}
                  title={recordingVoiceNote ? "Stop and attach voice note" : "Record voice note"}
                  onClick={() => {
                    if (recordingVoiceNote) stopVoiceNoteRecording();
                    else void startVoiceNoteRecording();
                  }}
                  disabled={
                    messagesStatus !== "loaded" ||
                    uploadingFile ||
                    sending ||
                    (!recordingVoiceNote && pendingAttachments.length >= 5)
                  }
                >
                  {recordingVoiceNote ? <Square aria-hidden="true" /> : <Mic aria-hidden="true" />}
                </button>
              <button
                className={styles.sendButton}
                type="submit"
                aria-label={
                  pendingAttachments.some((attachment) =>
                    attachment.mimeType.startsWith("audio/"),
                  )
                    ? "Send voice note"
                    : "Send message"
                }
                title={
                  pendingAttachments.some((attachment) =>
                    attachment.mimeType.startsWith("audio/"),
                  )
                    ? "Send voice note"
                    : "Send message"
                }
                disabled={
                  messagesStatus !== "loaded" ||
                  sending ||
                  uploadingFile ||
                  recordingVoiceNote ||
                  (!draft.trim() && pendingAttachments.length === 0)
                }
              >
                <Send aria-hidden="true" />
              </button>
              </div>
            </form>
          </>
        ) : section === "updates" ? (
          <section className={styles.statusStage} aria-label="Status">
            <div className={styles.statusStageContent}>
              <span className={styles.statusStageIcon}>
                <CircleDashed aria-hidden="true" />
              </span>
              <p className={styles.eyebrow}>YOUR DAY, YOUR WAY</p>
              <h2>Share a status</h2>
              <p className={styles.statusStageCopy}>
                Share a photo, video, or thought with your contacts. Status updates
                disappear after 24 hours.
              </p>
              <div className={styles.statusStageActions}>
                {isAuthenticated ? (
                  <>
                    <button
                      className={styles.primaryButton}
                      type="button"
                      onClick={openStatusComposer}
                    >
                      <Plus aria-hidden="true" />
                      Add status
                    </button>
                    <button
                      className={styles.secondaryButton}
                      type="button"
                      onClick={openStatusComposer}
                    >
                      <ImagePlus aria-hidden="true" />
                      Photo or video
                    </button>
                  </>
                ) : (
                  <a className={styles.primaryButton} href="/login">
                    Log in to share a status
                  </a>
                )}
              </div>
              {isAuthenticated && (
                <small className={styles.statusStageFootnote}>
                  Visibility follows the audience you choose when sharing.
                </small>
              )}
            </div>
          </section>
        ) : (
          <div className={styles.welcome}>
            <div className={styles.welcomeArtwork}>
              <div className={styles.artBubbleOne}>
                <MessageCircle aria-hidden="true" />
              </div>
              <div className={styles.artBubbleTwo}>
                <Users aria-hidden="true" />
              </div>
              <div className={styles.artCenter}>
                <span className={styles.artLogo} aria-hidden="true" />
              </div>
            </div>
            <p className={styles.eyebrow}>A LITTLE CLOSER, EVERY DAY</p>
            <h2>
              {section === "chats"
                ? "Your conversations, all in one place"
                : section === "groups"
                  ? "Bring your group conversations together"
                  : "Share the moments that matter"}
            </h2>
            <p className={styles.welcomeCopy}>
              {section === "chats"
                ? "Choose a conversation to get started."
                : section === "groups"
                  ? "Choose a group to continue the conversation."
                  : "Your status updates are available in the Updates list."}
            </p>
            {!isAuthenticated && section === "chats" && (
              <a className={styles.primaryButton} href="/login">
                Log in to Connectify
              </a>
            )}
          </div>
        )}
      </main>

      {detailsOpen && selectedChat && (
        <aside className={styles.contactPanel} aria-label="Contact details">
          <header className={styles.contactHeader}>
            <h2>{selectedChat.isGroup ? "Group info" : "Contact info"}</h2>
            <button
              type="button"
              className={styles.iconButton}
              aria-label="Close contact details"
              onClick={() => setDetailsOpen(false)}
            >
              <X aria-hidden="true" />
            </button>
          </header>
          <span className={`${styles.avatar} ${styles.contactAvatar}`}>
            {selectedChat.avatarUrl ? (
              <img src={selectedChat.avatarUrl} alt="" />
            ) : (
              initials(selectedChat.name)
            )}
          </span>
          <h3>{selectedChat.name}</h3>
          <p className={styles.contactStatus}>
            {selectedChat.isGroup ? "Group conversation" : "Connectify contact"}
          </p>
          {!selectedChat.isGroup && (
            <div className={styles.contactActions}>
              <button
                type="button"
                aria-label="Start voice call"
                disabled={activeCall !== null || incomingCall !== null || callStarting}
                title={
                  realtimeStatus !== "connected"
                    ? "Try again when the live connection is ready"
                    : activeCall || incomingCall
                      ? "A call is already in progress"
                      : "Start voice call"
                }
                onClick={() => void startCall("voice")}
              >
                <Phone aria-hidden="true" />
                Call
              </button>
              <button
                type="button"
                aria-label="Start video call"
                disabled={activeCall !== null || incomingCall !== null || callStarting}
                title={
                  realtimeStatus !== "connected"
                    ? "Try again when the live connection is ready"
                    : activeCall || incomingCall
                      ? "A call is already in progress"
                      : "Start video call"
                }
                onClick={() => void startCall("video")}
              >
                <Video aria-hidden="true" />
                Video call
              </button>
            </div>
          )}
          <section className={styles.contactBlock}>
            <h4>{selectedChat.isGroup ? "Description" : "About"}</h4>
            <p>{selectedChat.about || "No details available."}</p>
          </section>
          {selectedChat.isGroup && (
            <section className={styles.contactBlock}>
              <div className={styles.groupMembersHeading}>
                <h4>Members</h4>
                {groupMembers.some(
                  (member) => member.id === activeUserId && member.role === "admin",
                ) && (
                  <button
                    className={styles.textButton}
                    type="button"
                    onClick={openMemberSearch}
                  >
                    Add
                  </button>
                )}
              </div>
              {groupMembersStatus === "loading" && (
                <p className={styles.contactFootnote} role="status">Loading members…</p>
              )}
              {groupMembersStatus === "error" && (
                <p className={styles.inlineError} role="alert">{groupMembersError}</p>
              )}
              {groupMembersStatus === "loaded" && (
                <ul className={styles.groupMemberList}>
                  {groupMembers.map((member) => {
                    const isAdmin = groupMembers.some(
                      (item) => item.id === activeUserId && item.role === "admin",
                    );
                    const isSelf = member.id === activeUserId;
                    return (
                      <li key={member.id}>
                        <span className={styles.groupMemberAvatar}>
                          {member.photoUrl ? (
                            <img src={member.photoUrl} alt="" />
                          ) : (
                            initials(member.fullName)
                          )}
                        </span>
                        <span className={styles.groupMemberName}>
                          <strong>{member.fullName}{isSelf ? " (you)" : ""}</strong>
                          <small>{member.role === "admin" ? "Admin" : `@${member.username}`}</small>
                        </span>
                        {isAdmin && !isSelf && (
                          <div className={styles.groupMemberActions}>
                            <button
                              className={styles.textButton}
                              type="button"
                              disabled={Boolean(groupActionUserId)}
                              onClick={() =>
                                void updateGroupMember(
                                  member.role === "admin" ? "demote" : "promote",
                                  member.id,
                                )
                              }
                              aria-label={`${member.role === "admin" ? "Demote" : "Promote"} ${member.fullName}`}
                            >
                              {member.role === "admin" ? "Demote" : "Make admin"}
                            </button>
                            <button
                              className={styles.textButton}
                              type="button"
                              disabled={Boolean(groupActionUserId)}
                              onClick={() => void updateGroupMember("remove", member.id)}
                              aria-label={`Remove ${member.fullName}`}
                            >
                              Remove
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              {groupMembersError && groupMembersStatus !== "error" && (
                <p className={styles.inlineError} role="alert">{groupMembersError}</p>
              )}
              <button
                className={styles.secondaryButton}
                type="button"
                disabled={Boolean(groupActionUserId)}
                onClick={() => void updateGroupMember("leave")}
              >
                {groupActionUserId === "leave" ? "Leaving…" : "Leave group"}
              </button>
            </section>
          )}
          <p className={styles.contactFootnote}>
            {selectedChat.isGroup
              ? "Group membership changes are saved to the server."
              : "Availability and profile status are not shown in this workspace."}
          </p>
        </aside>
      )}

      <nav className={styles.mobileNav} aria-label="Mobile navigation">
        {navItems.map(({ key, label, icon: Icon }) => (
          <button
            type="button"
            key={key}
            className={section === key ? styles.mobileNavActive : ""}
            aria-current={section === key ? "page" : undefined}
            onClick={() => changeSection(key)}
          >
            <Icon aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
        {isAuthenticated && (
          <Link className={styles.mobileAccountNav} href="/settings" aria-label="Settings">
            <Settings aria-hidden="true" />
            <span>Settings</span>
          </Link>
        )}
        <button
          type="button"
          onClick={() => setThemeMenuOpen((open) => !open)}
          aria-label="Toggle appearance menu"
          aria-expanded={themeMenuOpen}
        >
          {selectedThemeIcon}
          <span>Theme</span>
        </button>
        {isAuthenticated ? (
          <button
            type="button"
            onClick={() => void logout()}
            disabled={logoutLoading}
          >
            <LogOut aria-hidden="true" />
            <span>{logoutLoading ? "Logging out…" : "Log out"}</span>
          </button>
        ) : (
          <a href="/login">
            <LogIn aria-hidden="true" />
            <span>Log in</span>
          </a>
        )}
      </nav>

      {themeMenuOpen && (
        <div className={styles.mobileThemeMenu} role="menu" aria-label="Appearance">
          <strong>Appearance</strong>
          {(
            [
              ["system", "System", <Settings key="mobile-system-icon" />],
              ["light", "Light", <Sun key="mobile-light-icon" />],
              ["dark", "Dark", <Moon key="mobile-dark-icon" />],
            ] as const
          ).map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              role="menuitemradio"
              aria-checked={theme === value}
              onClick={() => void chooseTheme(value)}
            >
              {Icon}
              {label}
            </button>
          ))}
        </div>
      )}

      {(themeError || logoutError) && (
        <div className={styles.feedbackAlert} role="alert">
          <span>{themeError || logoutError}</span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => {
              setThemeError("");
              setLogoutError("");
            }}
          >
            <X aria-hidden="true" />
          </button>
        </div>
      )}

      {newChatOpen && (
        <div
          className={styles.modalBackdrop}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeNewChat();
          }}
        >
          <section
            className={styles.newChatDialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-chat-title"
          >
            <header>
              <div>
                <p className={styles.eyebrow}>CONNECTIFY ACCOUNTS</p>
                <h2 id="new-chat-title">
                  {newChatMode === "group"
                    ? "Create a group"
                    : newChatMode === "add-member"
                      ? "Add group members"
                      : "Start a chat"}
                </h2>
              </div>
              <button
                className={styles.iconButton}
                type="button"
                aria-label="Close"
                onClick={closeNewChat}
              >
                <X aria-hidden="true" />
              </button>
            </header>
            <p>
              {newChatMode === "group"
                ? "Choose Connectify accounts to add to your group."
                : newChatMode === "add-member"
                  ? "Search for Connectify accounts to add to this group."
                  : "Find a Connectify account by name, username, or email."}
            </p>
            {newChatMode === "group" && (
              <div className={styles.searchBox}>
                <label className={styles.srOnly} htmlFor="group-name">
                  Group name
                </label>
                <input
                  id="group-name"
                  type="text"
                  value={groupName}
                  onChange={(event) => setGroupName(event.target.value)}
                  placeholder="Name your group"
                  maxLength={100}
                />
              </div>
            )}
            <div className={styles.searchBox}>
              <Search aria-hidden="true" />
              <label className={styles.srOnly} htmlFor="user-search">
                Search Connectify accounts
              </label>
              <input
                id="user-search"
                type="search"
                ref={userSearchInputRef}
                value={userQuery}
                disabled={!isAuthenticated}
                onChange={(event) => setUserQuery(event.target.value)}
                placeholder={
                  newChatMode === "direct"
                    ? "Name, username, or email"
                    : "Search by name or username"
                }
                autoComplete="off"
                maxLength={320}
              />
            </div>
            {!isAuthenticated && (
              <p className={styles.dialogMessage}>
                <a href="/login">Log in</a> to search for Connectify accounts.
              </p>
            )}
            {isAuthenticated && userQuery.trim().length < 2 && (
              <p className={styles.dialogMessage}>
                {newChatMode === "direct"
                  ? "Search by name, username, or exact email."
                  : "Enter at least 2 characters to search."}
              </p>
            )}
            {usersStatus === "loading" && (
              <p className={styles.dialogMessage} role="status">
                Searching accounts…
              </p>
            )}
            {usersStatus === "error" && (
              <div className={styles.dialogError} role="alert">
                <p>{usersError}</p>
                <button
                  type="button"
                  className={styles.textButton}
                  onClick={() => setUserSearchReloadKey((key) => key + 1)}
                >
                  Try search again
                </button>
              </div>
            )}
            {usersStatus === "loaded" && users.length === 0 && (
              <p className={styles.dialogMessage}>
                {newChatMode === "direct"
                  ? "No account found. Try their name, username, or exact email."
                  : "No matching accounts found."}
              </p>
            )}
            {createChatError && (
              <p className={styles.dialogError} role="alert">
                {createChatError}
              </p>
            )}
            {usersStatus === "loaded" && users.length > 0 && (
              <ul className={styles.userResults} aria-label="Matching accounts">
                {users.map((user) => (
                  <li key={user.id}>
                    <button
                      type="button"
                      className={styles.userResult}
                      disabled={
                        creatingChatFor !== null ||
                        (newChatMode === "add-member" &&
                          groupMembers.some((member) => member.id === user.id))
                      }
                      aria-pressed={
                        newChatMode === "group"
                          ? selectedGroupMemberIds.includes(user.id)
                          : undefined
                      }
                      onClick={() => {
                        if (newChatMode === "add-member") {
                          void addGroupMember(user);
                          return;
                        }
                        if (newChatMode === "direct") {
                          void startDirectChat(user);
                          return;
                        }
                        setSelectedGroupMemberIds((current) =>
                          current.includes(user.id)
                            ? current.filter((id) => id !== user.id)
                            : [...current, user.id],
                        );
                      }}
                    >
                      <span className={styles.avatar}>
                        {user.photoUrl ? (
                          <img src={user.photoUrl} alt="" />
                        ) : (
                          initials(user.fullName)
                        )}
                      </span>
                      <span className={styles.userResultText}>
                        <strong>{user.fullName}</strong>
                        <small>@{user.username}</small>
                      </span>
                      <span className={styles.userResultAction}>
                        {newChatMode === "group"
                          ? selectedGroupMemberIds.includes(user.id)
                            ? "Selected"
                            : "Add"
                          : newChatMode === "add-member"
                            ? groupMembers.some((member) => member.id === user.id)
                              ? "Member"
                              : creatingChatFor === user.id
                                ? "Adding…"
                                : "Add"
                          : creatingChatFor === user.id
                            ? "Starting…"
                            : "Chat"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className={styles.dialogActions}>
              {newChatMode === "group" && (
                <button
                  className={styles.primaryButton}
                  type="button"
                  disabled={groupName.trim().length < 2 || creatingChatFor !== null}
                  onClick={() => void createGroup()}
                >
                  {creatingChatFor === "group" ? "Creating…" : "Create group"}
                </button>
              )}
              <button
                className={styles.secondaryButton}
                type="button"
                onClick={closeNewChat}
              >
                Close
              </button>
            </div>
          </section>
        </div>
      )}
      {statusComposerOpen && (
        <div
          className={styles.statusComposerBackdrop}
          role="presentation"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !statusSubmitting
            ) {
              setStatusComposerOpen(false);
            }
          }}
        >
          <section
            className={styles.statusComposerDialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="status-composer-title"
          >
            <header className={styles.statusComposerHeader}>
              <div>
                <p className={styles.eyebrow}>STATUS UPDATE</p>
                <h2 id="status-composer-title">Share a status</h2>
              </div>
              <button
                type="button"
                className={styles.iconButton}
                aria-label="Close status composer"
                disabled={statusSubmitting}
                onClick={() => setStatusComposerOpen(false)}
              >
                <X aria-hidden="true" />
              </button>
            </header>
            <form
              className={styles.statusComposer}
              onSubmit={(event) => void submitStatus(event)}
            >
              <label htmlFor="status-text">What&apos;s on your mind?</label>
              <textarea
                id="status-text"
                value={statusDraft}
                onChange={(event) => setStatusDraft(event.target.value)}
                maxLength={700}
                rows={4}
                placeholder="Write a status or add a caption"
              />
              <input
                ref={statusMediaInputRef}
                type="file"
                accept="image/avif,image/gif,image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm"
                hidden
                onChange={chooseStatusMedia}
              />
              <button
                className={styles.secondaryButton}
                type="button"
                disabled={statusSubmitting}
                onClick={() => statusMediaInputRef.current?.click()}
              >
                <ImagePlus aria-hidden="true" />
                Add photo or video
              </button>
              {statusMedia && (
                <div className={styles.statusMediaSelection}>
                  <span>
                    {statusMedia.type.startsWith("video/") ? "Video" : "Photo"}:{" "}
                    {statusMedia.name} · {formatFileSize(statusMedia.size)}
                  </span>
                  <button
                    className={styles.textButton}
                    type="button"
                    disabled={statusSubmitting}
                    onClick={() => setStatusMedia(null)}
                  >
                    Remove
                  </button>
                </div>
              )}
              <div className={styles.statusComposerFooter}>
                <div className={styles.statusAudiencePicker}>
                  <label htmlFor="status-visibility">Who can see it?</label>
                  <select
                    id="status-visibility"
                    value={statusVisibility}
                    onChange={(event) =>
                      setStatusVisibility(
                        event.target.value as "everyone" | "contacts" | "nobody",
                      )
                    }
                  >
                    <option value="contacts">My contacts</option>
                    <option value="everyone">Everyone</option>
                    <option value="nobody">Only me</option>
                  </select>
                </div>
                <button
                  className={styles.primaryButton}
                  type="submit"
                  disabled={(!statusDraft.trim() && !statusMedia) || statusSubmitting}
                >
                  {statusSubmitting ? "Sharing…" : "Share status"}
                </button>
              </div>
              {statusesError && (
                <p className={styles.dialogError} role="alert">{statusesError}</p>
              )}
            </form>
          </section>
        </div>
      )}
      {activeStatus && (
        <div
          className={styles.statusViewerBackdrop}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeStatusViewer();
          }}
        >
          <section
            className={styles.statusViewer}
            role="dialog"
            aria-modal="true"
            aria-labelledby="status-viewer-title"
          >
            <div className={styles.statusViewerProgress} aria-hidden="true">
              {statusQueue.map((status, index) => (
                <span
                  className={
                    index < activeStatusIndex
                      ? styles.statusProgressComplete
                      : index === activeStatusIndex
                        ? styles.statusProgressCurrent
                        : ""
                  }
                  key={status.id}
                />
              ))}
            </div>
            <header className={styles.statusViewerHeader}>
              <span className={styles.statusViewerAvatar}>
                {activeStatus.photoUrl ? (
                  <img src={activeStatus.photoUrl} alt="" />
                ) : (
                  initials(activeStatus.fullName)
                )}
              </span>
              <span>
                <strong id="status-viewer-title">{activeStatus.fullName}</strong>
                <small>{timeLabel(activeStatus.createdAt)}</small>
              </span>
              {activeStatus.userId === activeUserId && (
                <button
                  type="button"
                  className={styles.statusViewerDelete}
                  onClick={() => void deleteStatus(activeStatus.id)}
                >
                  Delete
                </button>
              )}
              <button
                type="button"
                className={styles.statusViewerClose}
                aria-label="Close status"
                onClick={closeStatusViewer}
              >
                <X aria-hidden="true" />
              </button>
            </header>
            {statusQueue.length > 1 && (
              <div className={styles.statusViewerNavigation}>
                <button
                  type="button"
                  aria-label="Previous status"
                  disabled={activeStatusIndex === 0}
                  onClick={() => stepStatus(-1)}
                >
                  <ChevronLeft aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Next status"
                  disabled={activeStatusIndex >= statusQueue.length - 1}
                  onClick={() => stepStatus(1)}
                >
                  <ChevronRight aria-hidden="true" />
                </button>
              </div>
            )}
            {activeStatus.mediaUrl && activeStatus.kind === "image" && (
              <img
                className={styles.statusViewerMedia}
                src={activeStatus.mediaUrl}
                alt={`Status shared by ${activeStatus.fullName}`}
              />
            )}
            {activeStatus.mediaUrl && activeStatus.kind === "video" && (
              <video
                className={styles.statusViewerMedia}
                src={activeStatus.mediaUrl}
                controls
                playsInline
                autoPlay
              />
            )}
            {activeStatus.text && (
              <p className={styles.statusViewerText}>{activeStatus.text}</p>
            )}
            <small className={styles.statusViewerUsername}>@{activeStatus.username}</small>
            {statusesError && (
              <p className={styles.statusViewerError} role="alert">{statusesError}</p>
            )}
          </section>
        </div>
      )}
      {(incomingCall || activeCall) && (
        <div
          className={`${styles.callOverlay} ${
            activeCall?.kind === "video" ? styles.videoCallOverlay : ""
          }`}
          role="dialog"
          aria-modal="true"
          aria-label="Call"
        >
          <div
            className={`${styles.callCard} ${
              activeCall?.kind === "video" ? styles.videoCallCard : ""
            }`}
          >
            <div
              className={`${styles.callVideos} ${
                callKind === "voice" ? styles.audioCallView : ""
              }`}
            >
              <audio
                ref={remoteAudioRef}
                className={styles.remoteAudio}
                autoPlay
                aria-label="Call audio"
              />
              <video
                ref={remoteVideoRef}
                className={callKind === "voice" ? styles.audioOnlyVideo : styles.remoteVideo}
                autoPlay
                muted
                playsInline
              />
              {callKind === "voice" ? (
                <div className={styles.audioCallBadge}>
                  <Phone aria-hidden="true" />
                  <span>Voice call</span>
                </div>
              ) : (
                <video
                  ref={localVideoRef}
                  className={styles.localVideo}
                  autoPlay
                  muted
                  playsInline
                />
              )}
              {remotePlaybackBlocked && (
                <button
                  className={styles.callPlaybackPrompt}
                  type="button"
                  onClick={() => {
                    void Promise.all([
                      remoteVideoRef.current?.play(),
                      remoteAudioRef.current?.play(),
                    ])
                      .then(() => setRemotePlaybackBlocked(false))
                      .catch(() => setRemotePlaybackBlocked(true));
                  }}
                >
                  Tap to play call audio/video
                </button>
              )}
            </div>
            <strong>
              {incomingCall ? "Incoming " : ""}
              {callKind} call
            </strong>
            {callConversation && <small>{callConversation.name}</small>}
            <p className={styles.callStatus} role="status">{callStatusLabel}</p>
            {incomingCall && (
              <small className={styles.callPermissionHint}>
                Allow microphone access, and camera access for video, to accept.
              </small>
            )}
            {callError && <p className={styles.dialogError} role="alert">{callError}</p>}
            <div className={styles.callActions}>
              {incomingCall && (
                <button
                  className={styles.primaryButton}
                  type="button"
                  disabled={callStarting}
                  onClick={() => void acceptCall()}
                >
                  {callStarting ? "Connecting…" : "Accept"}
                </button>
              )}
              {activeCall && (
                <>
                  <button
                    className={`${styles.callControl} ${
                      microphoneEnabled ? "" : styles.callControlDisabled
                    }`}
                    type="button"
                    aria-label={microphoneEnabled ? "Mute microphone" : "Unmute microphone"}
                    aria-pressed={microphoneEnabled}
                    title={microphoneEnabled ? "Mute microphone" : "Unmute microphone"}
                    onClick={toggleCallMicrophone}
                  >
                    {microphoneEnabled ? <Mic aria-hidden="true" /> : <MicOff aria-hidden="true" />}
                    <span>{microphoneEnabled ? "Mute" : "Unmute"}</span>
                  </button>
                  {activeCall.kind === "video" && (
                    <button
                      className={`${styles.callControl} ${
                        cameraEnabled ? "" : styles.callControlDisabled
                      }`}
                      type="button"
                      aria-label={cameraEnabled ? "Turn camera off" : "Turn camera on"}
                      aria-pressed={cameraEnabled}
                      title={cameraEnabled ? "Turn camera off" : "Turn camera on"}
                      onClick={toggleCallCamera}
                    >
                      {cameraEnabled ? <Video aria-hidden="true" /> : <VideoOff aria-hidden="true" />}
                      <span>{cameraEnabled ? "Camera" : "Camera off"}</span>
                    </button>
                  )}
                </>
              )}
              <button
                className={styles.dangerButton}
                type="button"
                onClick={() => endCall(true)}
              >
                {incomingCall ? "Decline" : "End call"}
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
