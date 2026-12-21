// Global Search & Command Palette Modal (Ctrl+K / Cmd+K)
// Allows users to globally search for any configuration, parameter adjustment, tab, mouth style, or quick action.
import { useState, useEffect, useRef, useMemo } from 'react';
import {
  Search,
  SlidersHorizontal,
  AudioLines,
  ImagePlus,
  Smile,
  Film,
  Video,
  Maximize2,
  Sparkles,
  X,
  ChevronRight,
  Zap,
  Mic,
  Activity,
  Box,
  Compass,
} from 'lucide-react';

export type StudioInspectorTab = 'voice' | 'cast' | 'oral' | 'performance' | 'export';

export interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  setStudioInspectorTab: (tab: StudioInspectorTab) => void;
  handleReturnToCleanFullscreen: () => void;
  handleToggleLiveVideo: () => void;
  isLive: boolean;
  handleChangeMouthStyle: (style: any) => void;
  setOralDebugActive: (active: boolean) => void;
  setShowQuickSwitcherModal: (show: boolean) => void;
  setShowAvatarProfileModal: (show: boolean) => void;
}

interface SearchItem {
  id: string;
  title: string;
  category: '导航标签' | '口型风格' | '参数调节' | '快捷操作';
  description: string;
  keywords: string[];
  icon: typeof Search;
  action: () => void;
}

export function GlobalSearchModal({
  isOpen,
  onClose,
  setStudioInspectorTab,
  handleReturnToCleanFullscreen,
  handleToggleLiveVideo,
  isLive,
  handleChangeMouthStyle,
  setOralDebugActive,
  setShowQuickSwitcherModal,
  setShowAvatarProfileModal,
}: GlobalSearchModalProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  const items: SearchItem[] = useMemo(
    () => [
      // Navigation Tabs
      {
        id: 'tab-voice',
        title: '声音配置 (Voice Tab)',
        category: '导航标签',
        description: '切换至声音配置面板：ElevenLabs 语音、TTS 朗读、语言选择与发音人。',
        keywords: ['声音', 'voice', 'tts', 'elevenlabs', '语音', '语言', 'lang', 'speak'],
        icon: AudioLines,
        action: () => {
          setStudioInspectorTab('voice');
          onClose();
        },
      },
      {
        id: 'tab-cast',
        title: '校准与形象 (Cast Tab)',
        category: '导航标签',
        description: '切换至校准与形象面板：更换肖像照片、嘴部风格与面部锚点精调。',
        keywords: ['校准', 'cast', 'image', 'photo', 'portrait', '照片', '形象', '锚点', 'anchor', 'face'],
        icon: ImagePlus,
        action: () => {
          setStudioInspectorTab('cast');
          onClose();
        },
      },
      {
        id: 'tab-oral',
        title: '口齿舌头与牙齿 (Oral & Teeth)',
        category: '导航标签',
        description: '切换至口齿与牙齿面板：牙齿亮度、齿间距、舌头抬起/卷曲与三维口腔纵深。',
        keywords: ['口齿', 'oral', 'teeth', '牙齿', 'tongue', '舌头', 'depth', '三维', 'cavity', '音素'],
        icon: SlidersHorizontal,
        action: () => {
          setStudioInspectorTab('oral');
          setOralDebugActive(true);
          onClose();
        },
      },
      {
        id: 'tab-performance',
        title: '表演与追踪 (Performance)',
        category: '导航标签',
        description: '切换至表演面板：实时摄像头追踪、平滑度、眨眼检测、心跳与肢体运动。',
        keywords: ['表演', 'performance', 'tracking', 'camera', '摄像头', 'blink', '眨眼', 'heartbeat', '心跳', 'body'],
        icon: Smile,
        action: () => {
          setStudioInspectorTab('performance');
          onClose();
        },
      },
      {
        id: 'tab-export',
        title: '分段与视频导出 (Export)',
        category: '导航标签',
        description: '切换至导出面板：25fps 视频导出、音频同步检查与分段 MP4 录制。',
        keywords: ['导出', 'export', 'video', 'mp4', 'record', '录制', 'sync', '音频'],
        icon: Film,
        action: () => {
          setStudioInspectorTab('export');
          onClose();
        },
      },

      // Mouth Styles
      {
        id: 'style-lips',
        title: '切换风格：真实嘴唇 (Lips Style)',
        category: '口型风格',
        description: '启用全画质真实嘴唇渲染、湿线反射、牙齿遮挡与三维口腔层次。',
        keywords: ['lips', '真实', 'style', '风格', 'mouth', '嘴巴', 'realistic'],
        icon: Box,
        action: () => {
          handleChangeMouthStyle('lips');
          setStudioInspectorTab('cast');
          onClose();
        },
      },
      {
        id: 'style-anime',
        title: '切换风格：动漫风 (Anime Style)',
        category: '口型风格',
        description: '切换至动漫插画风口型渲染，线条清晰轻快。',
        keywords: ['anime', '动漫', 'style', '风格', '二次元'],
        icon: Sparkles,
        action: () => {
          handleChangeMouthStyle('anime');
          setStudioInspectorTab('cast');
          onClose();
        },
      },
      {
        id: 'style-bunny',
        title: '切换风格：萌兔齿 (Bunny Style)',
        category: '口型风格',
        description: '切换至兔牙突出造型，灵动俏皮。',
        keywords: ['bunny', '兔', '萌兔', 'style', '风格'],
        icon: Compass,
        action: () => {
          handleChangeMouthStyle('bunny');
          setStudioInspectorTab('cast');
          onClose();
        },
      },
      {
        id: 'style-cat',
        title: '切换风格：猫咪齿 (Cat Style)',
        category: '口型风格',
        description: '切换至猫咪犬齿上翻造型，适合二次元萌态。',
        keywords: ['cat', '猫', '猫咪', 'style', '风格'],
        icon: Zap,
        action: () => {
          handleChangeMouthStyle('cat');
          setStudioInspectorTab('cast');
          onClose();
        },
      },

      // Parameter Adjustments & Feature Directs
      {
        id: 'param-teeth',
        title: '调整牙齿与牙龈配置 (Teeth & Gums)',
        category: '参数调节',
        description: '前往口齿面板调节牙齿亮度、齿隙、咬合高度及牙龈样式。',
        keywords: ['teeth', '牙齿', 'brightness', '亮度', 'gap', '间距', 'gum', '牙龈', 'dental'],
        icon: SlidersHorizontal,
        action: () => {
          setStudioInspectorTab('oral');
          onClose();
        },
      },
      {
        id: 'param-tongue',
        title: '调节舌头发音形态 (Tongue Shape & Lift)',
        category: '参数调节',
        description: '调节舌头抬起高度、卷曲度、前伸量及音素过渡节奏。',
        keywords: ['tongue', '舌头', 'lift', '抬起', 'curl', '卷曲', 'protrusion', '前伸', 'phoneme', '音素'],
        icon: Activity,
        action: () => {
          setStudioInspectorTab('oral');
          setOralDebugActive(true);
          onClose();
        },
      },
      {
        id: 'param-voice',
        title: '配置语音服务与 TTS 朗读文本',
        category: '参数调节',
        description: '输入朗读文本或配置 ElevenLabs 声音 TIMBRE 与 API 密钥。',
        keywords: ['tts', 'voice', 'prompt', '文本', '朗读', 'elevenlabs', 'timbre', '音色'],
        icon: Mic,
        action: () => {
          setStudioInspectorTab('voice');
          onClose();
        },
      },
      {
        id: 'action-fit-portrait',
        title: '一键完整人像适配与缩放 (Full Subject Fit & Scale)',
        category: '快捷操作',
        description: '完整展示整个人物（消除头顶或全身裁剪），按比例自适应缩放并智能填充背景，后续口型与动作使用处理后的图片。',
        keywords: ['fit', 'scale', '缩放', '完整', '人像', '全身', '照片', '裁剪', 'crop', 'contain', '图片处理', '一键'],
        icon: Maximize2,
        action: () => {
          setStudioInspectorTab('cast');
          onClose();
        },
      },
      {
        id: 'param-stage-height',
        title: '舞台站立高度与身材缩放 (Standing Height & Stature)',
        category: '参数调节',
        description: '在首页调节人物在舞台上站立的垂直高度（-120px 至 +120px）与身材缩放比例。',
        keywords: ['高度', '站立', '舞台', 'height', 'offset', '身材', '比例', 'stature', 'scale', '背景'],
        icon: SlidersHorizontal,
        action: () => {
          setStudioInspectorTab('cast');
          onClose();
        },
      },

      // Quick Actions
      {
        id: 'action-live',
        title: isLive ? '停止实时视频追踪 (Stop Live Video)' : '启动实时视频追踪 (Start Live Video)',
        category: '快捷操作',
        description: '通过网页摄像头实时驱动数字人表情与面部追踪。',
        keywords: ['live', 'video', '视频', '摄像头', '追踪', 'camera', '启动'],
        icon: Video,
        action: () => {
          handleToggleLiveVideo();
          onClose();
        },
      },
      {
        id: 'action-clean',
        title: '切换至全屏清洁视图 (Clean Fullscreen View)',
        category: '快捷操作',
        description: '隐藏工作台面板，进入沉浸式全屏数字人舞台。',
        keywords: ['clean', 'fullscreen', '全屏', '沉浸', 'view', '视图'],
        icon: Maximize2,
        action: () => {
          handleReturnToCleanFullscreen();
          onClose();
        },
      },
      {
        id: 'action-switcher',
        title: '快速切换人物与背景预设',
        category: '快捷操作',
        description: '打开快捷预设弹窗，一键更换不同数字人形象或背景场景。',
        keywords: ['switcher', 'avatar', 'preset', '人物', '背景', '预设', '切换', 'stage'],
        icon: Sparkles,
        action: () => {
          setShowQuickSwitcherModal(true);
          onClose();
        },
      },
      {
        id: 'action-profile',
        title: '管理数字人档案与云端备份',
        category: '快捷操作',
        description: '导出、导入或云端保存当前数字人的全套锚点与偏好配置。',
        keywords: ['profile', 'backup', '档案', '云端', '备份', 'export', 'import'],
        icon: Film,
        action: () => {
          setShowAvatarProfileModal(true);
          onClose();
        },
      },
    ],
    [
      setStudioInspectorTab,
      onClose,
      handleChangeMouthStyle,
      setOralDebugActive,
      handleToggleLiveVideo,
      isLive,
      handleReturnToCleanFullscreen,
      setShowQuickSwitcherModal,
      setShowAvatarProfileModal,
    ]
  );

  const filteredItems = useMemo(() => {
    if (!query.trim()) return items;
    const q = query.toLowerCase().trim();
    return items.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.keywords.some((kw) => kw.toLowerCase().includes(q))
    );
  }, [items, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, filteredItems.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + filteredItems.length) % Math.max(1, filteredItems.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filteredItems[selectedIndex]) {
        filteredItems[selectedIndex].action();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 pt-16 sm:pt-24 px-4 backdrop-blur-sm animate-in fade-in duration-150">
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-900/10 flex flex-col max-h-[75vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Header Input */}
        <div className="relative flex items-center border-b border-slate-200 px-4 py-3 bg-slate-50/70">
          <Search className="h-5 w-5 text-slate-400 shrink-0 mr-3" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="搜索配置、参数、面板、功能或快捷操作（例如：牙齿、语音、舌头、切换人物...）"
            className="w-full bg-transparent text-sm sm:text-base text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          <div className="flex items-center gap-1.5 ml-2 shrink-0">
            <span className="hidden sm:inline-flex items-center rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-mono text-slate-500 shadow-sm">
              ESC
            </span>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Results List */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filteredItems.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              没有找到与 “<span className="font-semibold text-slate-800">{query}</span>” 相关的配置或参数。
            </div>
          ) : (
            filteredItems.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.action}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={`w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
                    isSelected ? 'bg-blue-600 text-white shadow-sm' : 'hover:bg-slate-100 text-slate-900'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                        isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold truncate">{item.title}</span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-md font-medium shrink-0 ${
                            isSelected
                              ? 'bg-blue-700 text-blue-100'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {item.category}
                        </span>
                      </div>
                      <p
                        className={`text-xs truncate mt-0.5 ${
                          isSelected ? 'text-blue-100' : 'text-slate-500'
                        }`}
                      >
                        {item.description}
                      </p>
                    </div>
                  </div>
                  <ChevronRight
                    className={`h-4 w-4 shrink-0 ${isSelected ? 'text-white' : 'text-slate-400'}`}
                  />
                </button>
              );
            })
          )}
        </div>

        {/* Footer Hint */}
        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/80 px-4 py-2.5 text-[11px] text-slate-500">
          <div className="flex items-center gap-3">
            <span>使用 ↑↓ 键选择</span>
            <span>·</span>
            <span>回车键确认</span>
            <span>·</span>
            <span className="font-mono text-slate-600">快捷键: Ctrl+K / Cmd+K</span>
          </div>
          <span className="font-medium text-slate-600">VoxFrame 全局配置搜索</span>
        </div>
      </div>
    </div>
  );
}
