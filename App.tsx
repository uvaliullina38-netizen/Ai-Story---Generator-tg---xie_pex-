
import React, { useState, useCallback, useEffect, useRef, useMemo, createContext, useContext } from 'react';
import useLocalStorage from './hooks/useLocalStorage';
import { useIndexedDBStorage } from './hooks/useIndexedDBStorage';
import type { Story, Character, StoryBlock, AIRule } from './types';
import { PlusIcon, PencilIcon, ArrowLeftIcon, TrashIcon, PaperAirplaneIcon, SparklesIcon, CheckIcon, XMarkIcon, SettingsIcon, BookOpenIcon, AIAssistantIcon, ArrowPathIcon, ChevronLeftIcon, ChevronRightIcon, DocumentTextIcon, ArchiveBoxIcon, ImageIcon } from './components/icons';
import { fileToBase64 } from './utils/fileUtils';
import { generateStoryContent, generateCoverImage, regenerateStoryBlock, parseCharacterDescription, getAI_AssistantResponse } from './services/geminiService';

// --- CONSTANTS ---
const DEFAULT_COVER_SVG = 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 160" fill="none"><rect x="1" y="1" width="118" height="158" rx="4" fill="var(--bg-secondary)" stroke="var(--border)" stroke-width="2"/><path stroke="var(--text-secondary)" stroke-width="2" d="M20 90l20-20a2 2 0 012.828 0l20 20 M70 80l15-15a2 2 0 012.828 0l20 20"/><circle cx="45" cy="45" r="8" stroke="var(--text-secondary)" stroke-width="2"/></svg>');


// --- LOCALIZATION ---
import locales from './locales';
type Language = 'ru' | 'en';
const LocalizationContext = createContext({
    lang: 'en' as Language,
    setLang: (lang: Language) => {},
    t: (key: string, options?: { [key: string]: string | number }) => key,
});
const useLocalization = () => useContext(LocalizationContext);

const LocalizationProvider = ({ children }: { children: React.ReactNode }) => {
    const [lang, setLang] = useLocalStorage<Language>('ai-story-lang', 'en');
    const t = useCallback((key: string, options?: { [key: string]: string | number }): string => {
        const keys = key.split('.');
        let result: any = locales[lang];
        for (const k of keys) {
            result = result?.[k];
            if (result === undefined) return key;
        }
        if (typeof result === 'string' && options) {
            return Object.entries(options).reduce((acc, [optKey, optVal]) => {
                return acc.replace(`{{${optKey}}}`, String(optVal));
            }, result);
        }
        return result || key;
    }, [lang]);

    return (
        <LocalizationContext.Provider value={{ lang, setLang, t }}>
            {children}
        </LocalizationContext.Provider>
    );
};


// --- THEME MANAGEMENT ---
const themes = {
    classic: 'theme-classic', dusk: 'theme-dusk',
    sunset: 'theme-sunset', forest: 'theme-forest', neon: 'theme-neon',
};
type ThemeName = keyof typeof themes;

const ThemeContext = createContext({
    theme: 'classic' as ThemeName,
    setTheme: (theme: ThemeName) => {},
});
const useTheme = () => useContext(ThemeContext);

const ThemeProvider = ({ children }: { children: React.ReactNode }) => {
    const [theme, setTheme] = useLocalStorage<ThemeName>('ai-story-theme', 'classic');
    return (
        <ThemeContext.Provider value={{ theme, setTheme }}>
            {children}
        </ThemeContext.Provider>
    );
};

const ThemeStyles = () => (
    <style>{`
    :root { transition: color 0.4s, background-color 0.4s; }
    .theme-classic { --bg-primary: #ffffff; --bg-secondary: #f3f4f6; --text-primary: #111827; --text-secondary: #6b7280; --accent: #000000; --border: #e5e7eb; }
    .theme-dusk { --bg-primary: #111827; --bg-secondary: #1f2937; --text-primary: #f9fafb; --text-secondary: #9ca3af; --accent: #38bdf8; --border: #374151; }
    .theme-sunset { --bg-primary: #fff7ed; --bg-secondary: #ffedd5; --text-primary: #7c2d12; --text-secondary: #b45309; --accent: #f97316; --border: #fed7aa; }
    .theme-forest { --bg-primary: #f0fff4; --bg-secondary: #dcfce7; --text-primary: #14532d; --text-secondary: #166534; --accent: #22c55e; --border: #bbf7d0; }
    .theme-neon { --bg-primary: #000000; --bg-secondary: #1a1a1a; --text-primary: #f67280; --text-secondary: #c06c84; --accent: #6c5b7b; --border: #355c7d; }
    body { background-color: var(--bg-primary); color: var(--text-primary); }
    ::selection { background-color: var(--accent); color: var(--bg-primary); }
  `}</style>
);

// --- SETTINGS CONTEXT ---
interface AppSettings {
    fontStyle: 'serif' | 'sans-serif' | 'monospace';
    fontSize: number;
    lineHeight: number;
    aiTemperature: number;
    responseLength: 'short' | 'medium' | 'long';
    autoScroll: boolean;
    highContrast: boolean;
}
const defaultSettings: AppSettings = {
    fontStyle: 'serif', fontSize: 18, lineHeight: 1.7,
    aiTemperature: 0.7, responseLength: 'medium',
    autoScroll: true, highContrast: false,
};
const SettingsContext = createContext({
    settings: defaultSettings,
    setSettings: (settings: React.SetStateAction<AppSettings>) => {},
});
const useSettings = () => useContext(SettingsContext);

const SettingsProvider = ({ children }: { children: React.ReactNode }) => {
    const [settings, setSettings] = useLocalStorage<AppSettings>('ai-story-settings-v1', defaultSettings);
    return (
        <SettingsContext.Provider value={{ settings, setSettings }}>
            {children}
        </SettingsContext.Provider>
    );
};


// --- REUSABLE COMPONENTS ---

const AppButton = ({ onClick, children, className = '', disabled = false, 'aria-label': ariaLabel, variant = 'primary' }: {
    onClick?: () => void;
    children: React.ReactNode;
    className?: string;
    disabled?: boolean;
    'aria-label'?: string;
    variant?: 'primary' | 'secondary' | 'danger';
}) => {
    const variantClasses = {
        primary: 'bg-[--accent] text-[--bg-primary] hover:opacity-80',
        secondary: 'bg-[--bg-secondary] text-[--text-primary] hover:bg-[--border]',
        danger: 'bg-red-600 text-white hover:bg-red-700',
    };
    return (
        <button
            onClick={onClick}
            disabled={disabled}
            aria-label={ariaLabel}
            className={`px-5 py-2.5 rounded-lg font-semibold transition-all duration-200 ease-in-out disabled:opacity-50 disabled:cursor-not-allowed ${variantClasses[variant]} ${className}`}
        >
            {children}
        </button>
    );
};


const ConfirmationModal = ({ isOpen, onConfirm, onCancel, title, message }: { isOpen: boolean, onConfirm: () => void, onCancel: () => void, title: string, message: string }) => {
    const { t } = useLocalization();
    if (!isOpen) return null;
    return (
        <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 animate-fade-in">
            <div className="bg-[--bg-primary] p-8 rounded-xl shadow-2xl w-full max-w-sm border border-[--border] animate-slide-in-up">
                <h3 className="text-xl font-bold text-[--text-primary] mb-4">{title}</h3>
                <p className="text-md text-[--text-secondary] mb-6">{message}</p>
                <div className="flex justify-end space-x-4">
                    <AppButton onClick={onCancel} variant="secondary">{t('buttons.cancel')}</AppButton>
                    <AppButton onClick={onConfirm} variant="danger">{t('buttons.confirm')}</AppButton>
                </div>
            </div>
        </div>
    );
};

const SettingsModal = ({ isOpen, onClose }: {
    isOpen: boolean; onClose: () => void;
}) => {
    const { lang, setLang, t } = useLocalization();
    const { settings, setSettings } = useSettings();
    const { theme, setTheme } = useTheme();

    if (!isOpen) return null;
    
    const SettingRow = ({ label, children }: { label: string, children: React.ReactNode }) => (
        <div>
            <label className="block text-sm font-medium text-[--text-secondary] mb-2">{label}</label>
            {children}
        </div>
    );
    
    const updateSetting = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
        setSettings(prev => ({...prev, [key]: value}));
    }

    return (
        <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 animate-fade-in" onClick={onClose}>
            <div className="bg-[--bg-primary] p-6 rounded-xl shadow-2xl w-full max-w-md border border-[--border] animate-slide-in-up max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
                <h2 className="text-2xl font-bold text-[--text-primary] mb-6">{t('settings.title')}</h2>
                
                <div className="space-y-6">
                    <section>
                        <h3 className="text-lg font-semibold text-[--text-primary] border-b border-[--border] pb-2 mb-4">{t('settings.general_section')}</h3>
                        <div className="space-y-4">
                            <SettingRow label={t('settings.language')}>
                                <div className="flex gap-2">
                                    <AppButton onClick={() => setLang('ru')} variant={lang === 'ru' ? 'primary' : 'secondary'} className="flex-1">Русский</AppButton>
                                    <AppButton onClick={() => setLang('en')} variant={lang === 'en' ? 'primary' : 'secondary'} className="flex-1">English</AppButton>
                                </div>
                            </SettingRow>
                             <SettingRow label={t('settings.theme')}>
                                <div className="grid grid-cols-3 gap-2">
                                    {(Object.keys(themes) as ThemeName[]).map(themeName => (
                                        <button key={themeName} onClick={() => setTheme(themeName)} className={`capitalize p-2 rounded-md text-sm transition-all ${theme === themeName ? 'ring-2 ring-offset-2 ring-offset-[--bg-primary] ring-[--accent]' : ''} ${themes[themeName]}`}>
                                            {t(`themes.${themeName}`)}
                                        </button>
                                    ))}
                                </div>
                            </SettingRow>
                        </div>
                    </section>
                    
                    <section>
                        <h3 className="text-lg font-semibold text-[--text-primary] border-b border-[--border] pb-2 mb-4">{t('settings.typography_section')}</h3>
                        <div className="space-y-4">
                            <SettingRow label={t('settings.font_style')}>
                                <select value={settings.fontStyle} onChange={e => updateSetting('fontStyle', e.target.value as AppSettings['fontStyle'])} className="w-full p-2 bg-[--bg-secondary] border border-[--border] rounded-md">
                                    <option value="serif">{t('settings.font_serif')}</option>
                                    <option value="sans-serif">{t('settings.font_sans')}</option>
                                    <option value="monospace">{t('settings.font_mono')}</option>
                                </select>
                            </SettingRow>
                            <SettingRow label={`${t('settings.font_size')} (${settings.fontSize}px)`}>
                               <input type="range" min="12" max="24" value={settings.fontSize} onChange={e => updateSetting('fontSize', parseInt(e.target.value, 10))} className="w-full" />
                            </SettingRow>
                            <SettingRow label={`${t('settings.line_height')} (${settings.lineHeight.toFixed(1)})`}>
                               <input type="range" min="1.2" max="2.2" step="0.1" value={settings.lineHeight} onChange={e => updateSetting('lineHeight', parseFloat(e.target.value))} className="w-full" />
                            </SettingRow>
                        </div>
                    </section>
                    
                    <section>
                        <h3 className="text-lg font-semibold text-[--text-primary] border-b border-[--border] pb-2 mb-4">{t('settings.ai_section')}</h3>
                         <div className="space-y-4">
                            <SettingRow label={`${t('settings.ai_creativity')} (${settings.aiTemperature === 0.2 ? t('settings.creativity_focused') : settings.aiTemperature === 1.0 ? t('settings.creativity_creative') : t('settings.creativity_balanced')})`}>
                               <input type="range" min="0.2" max="1.0" step="0.1" value={settings.aiTemperature} onChange={e => updateSetting('aiTemperature', parseFloat(e.target.value))} className="w-full" />
                            </SettingRow>
                             <SettingRow label={t('settings.response_length')}>
                                <select value={settings.responseLength} onChange={e => updateSetting('responseLength', e.target.value as AppSettings['responseLength'])} className="w-full p-2 bg-[--bg-secondary] border border-[--border] rounded-md">
                                    <option value="short">{t('settings.length_short')}</option>
                                    <option value="medium">{t('settings.length_medium')}</option>
                                    <option value="long">{t('settings.length_long')}</option>
                                </select>
                            </SettingRow>
                        </div>
                    </section>

                    <section>
                         <h3 className="text-lg font-semibold text-[--text-primary] border-b border-[--border] pb-2 mb-4">{t('settings.interface_section')}</h3>
                        <div className="flex justify-between items-center">
                            <span className="text-sm font-medium text-[--text-secondary]">{t('settings.auto_scroll')}</span>
                            <button onClick={() => updateSetting('autoScroll', !settings.autoScroll)} className={`w-12 h-6 rounded-full flex items-center transition-colors ${settings.autoScroll ? 'bg-[--accent]' : 'bg-[--bg-secondary]'}`}>
                                <span className={`block w-5 h-5 bg-white rounded-full transform transition-transform ${settings.autoScroll ? 'translate-x-6' : 'translate-x-1'}`}/>
                            </button>
                        </div>
                         <div className="flex justify-between items-center mt-4">
                            <span className="text-sm font-medium text-[--text-secondary]">{t('settings.high_contrast')}</span>
                            <button onClick={() => updateSetting('highContrast', !settings.highContrast)} className={`w-12 h-6 rounded-full flex items-center transition-colors ${settings.highContrast ? 'bg-[--accent]' : 'bg-[--bg-secondary]'}`}>
                                <span className={`block w-5 h-5 bg-white rounded-full transform transition-transform ${settings.highContrast ? 'translate-x-6' : 'translate-x-1'}`}/>
                            </button>
                        </div>
                    </section>
                </div>

                <div className="mt-8 flex justify-end">
                     <AppButton onClick={onClose} variant="primary">{t('buttons.close')}</AppButton>
                </div>
            </div>
        </div>
    );
}

const AIAssistantModal = ({ isOpen, onClose }: { isOpen: boolean; onClose: () => void; }) => {
    const { t, lang } = useLocalization();
    const [history, setHistory] = useState<{ role: 'user' | 'model', text: string }[]>([]);
    const [userInput, setUserInput] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const chatEndRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (isOpen && history.length === 0) {
            setHistory([{ role: 'model', text: t('assistant.greeting') }]);
        }
        chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [isOpen, t, history]);

    const handleSend = async () => {
        if (!userInput.trim() || isLoading) return;
        const newHistory = [...history, { role: 'user' as const, text: userInput }];
        setHistory(newHistory);
        setUserInput('');
        setIsLoading(true);

        const response = await getAI_AssistantResponse(newHistory, lang);
        setHistory([...newHistory, { role: 'model' as const, text: response }]);
        setIsLoading(false);
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 animate-fade-in" onClick={onClose}>
            <div className="bg-[--bg-primary] rounded-xl shadow-2xl w-full max-w-lg h-[80vh] border border-[--border] animate-slide-in-up flex flex-col" onClick={e => e.stopPropagation()}>
                <header className="p-4 border-b border-[--border] flex justify-between items-center">
                    <h2 className="text-xl font-bold text-[--text-primary] flex items-center gap-2"><AIAssistantIcon/> {t('assistant.title')}</h2>
                    <button onClick={onClose} className="p-1 rounded-full hover:bg-[--bg-secondary]"><XMarkIcon className="w-5 h-5"/></button>
                </header>
                <main className="flex-1 overflow-y-auto p-4 space-y-4">
                    {history.map((msg, index) => (
                        <div key={index} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                            <div className={`max-w-[80%] p-3 rounded-lg ${msg.role === 'user' ? 'bg-[--accent] text-[--bg-primary]' : 'bg-[--bg-secondary]'}`}>
                                <div className="prose prose-sm text-inherit" dangerouslySetInnerHTML={{ __html: msg.text.replace(/```tsx\n([\s\S]*?)\n```/g, '<pre><code class="language-tsx">$1</code></pre>') }}/>
                            </div>
                        </div>
                    ))}
                    {isLoading && <div className="flex justify-start"><div className="p-3 rounded-lg bg-[--bg-secondary]">...</div></div>}
                    <div ref={chatEndRef} />
                </main>
                <footer className="p-4 border-t border-[--border]">
                    <div className="flex items-center space-x-2">
                        <input type="text" value={userInput} onChange={e => setUserInput(e.target.value)} placeholder={t('assistant.placeholder')} onKeyPress={e => e.key === 'Enter' && handleSend()} className="w-full p-2 bg-[--bg-secondary] border border-[--border] rounded-md focus:ring-2 focus:ring-[--accent] focus:outline-none"/>
                        <AppButton onClick={handleSend} disabled={isLoading}><PaperAirplaneIcon className="w-5 h-5"/></AppButton>
                    </div>
                </footer>
            </div>
        </div>
    );
};


// --- VIEW COMPONENTS ---

const HomePage = ({ stories, onCreate, onSelectStory, onEditStory, onDeleteStory }: {
    stories: Story[];
    onCreate: () => void;
    onSelectStory: (id: string) => void;
    onEditStory: (id: string) => void;
    onDeleteStory: (id: string) => void;
}) => {
    const { t } = useLocalization();
    return (
    <div className="p-4 sm:p-6 md:p-8 animate-view-change">
        {stories.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-[80vh] text-center animated-element">
                 <h1 className="text-5xl font-bold text-[--text-primary] mb-4 tracking-tight">{t('home.welcome_title')}</h1>
                 <p className="text-xl text-[--text-secondary] mb-10 max-w-xl">{t('home.welcome_subtitle')}</p>
                <AppButton
                    onClick={onCreate}
                    className="flex items-center gap-3 text-lg"
                    aria-label={t('home.create_first_story_aria')}
                >
                    <PlusIcon className="w-6 h-6" />
                    <span>{t('home.create_first_story')}</span>
                </AppButton>
            </div>
        ) : (
            <div>
                <div className="flex justify-between items-center mb-8 animated-element">
                    <h1 className="text-4xl font-bold text-[--text-primary]">{t('home.my_stories')}</h1>
                     <AppButton onClick={onCreate} className="rounded-full !p-3" aria-label={t('home.create_new_story_aria')}>
                        <PlusIcon className="w-6 h-6" />
                    </AppButton>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6">
                    {stories.map((story, index) => (
                        <div key={story.id} className="group relative animated-element" style={{animationDelay: `${index * 50}ms`}}>
                            <div className="cursor-pointer aspect-[3/4] rounded-lg shadow-lg overflow-hidden block border border-[--border] transform transition-all duration-300 story-card-hover">
                                <img src={story.cover} alt={story.title} className="w-full h-full object-cover transition-transform duration-300" />
                                <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent flex flex-col justify-end p-3 transition-colors duration-300">
                                   <p className="font-bold text-white text-lg truncate">{story.title || t('edit.unnamed_story')}</p>
                                </div>
                                <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-300" onClick={() => onSelectStory(story.id)}>
                                     <button className="flex items-center gap-2 text-white font-bold text-lg bg-white/20 backdrop-blur-sm px-4 py-2 rounded-full hover:bg-white/30 transform active:scale-95 transition-all button-animate">
                                         <BookOpenIcon className="w-5 h-5"/>
                                         {t('buttons.read')}
                                     </button>
                                </div>
                            </div>
                             <div className="absolute top-2 right-2 flex flex-col gap-2 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                                <button onClick={() => onEditStory(story.id)} className="p-2 bg-[--bg-primary]/80 backdrop-blur-sm rounded-full text-[--text-primary] shadow-md hover:bg-[--bg-secondary] transition-all" aria-label={`${t('buttons.edit')} ${story.title}`}>
                                    <PencilIcon className="w-5 h-5" />
                                </button>
                                <button onClick={() => onDeleteStory(story.id)} className="p-2 bg-[--bg-primary]/80 backdrop-blur-sm rounded-full text-red-500 shadow-md hover:bg-[--bg-secondary] transition-all" aria-label={`${t('buttons.delete')} ${story.title}`}>
                                    <TrashIcon className="w-5 h-5" />
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        )}
    </div>
);
};


const EditStoryView = ({ story, onSave, onBack }: { story: Story; onSave: (updatedStory: Story) => void; onBack: () => void; }) => {
    const { t, lang } = useLocalization();
    const [editableStory, setEditableStory] = useState(story);
    const [newCharacter, setNewCharacter] = useState<Omit<Character, 'id'>>({ name: '', avatar: '', personality: '', appearance: '', communicationStyle: '' });
    const [rawCharDesc, setRawCharDesc] = useState('');
    const [isParsingChar, setIsParsingChar] = useState(false);
    const [isGeneratingCover, setIsGeneratingCover] = useState(false);
    const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'unsaved'>('saved');
    const avatarInputRef = useRef<HTMLInputElement>(null);
    const coverInputRef = useRef<HTMLInputElement>(null);
    const saveTimeoutRef = useRef<number | null>(null);

    useEffect(() => {
        if(JSON.stringify(editableStory) !== JSON.stringify(story)) {
            setSaveStatus('unsaved');
            if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
            saveTimeoutRef.current = window.setTimeout(() => {
                setSaveStatus('saving');
                onSave(editableStory);
                setTimeout(() => setSaveStatus('saved'), 1000);
            }, 1500);
        }
        return () => {
            if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
        };
    }, [editableStory, story, onSave]);

    const handleCharacterAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            setNewCharacter({ ...newCharacter, avatar: await fileToBase64(e.target.files[0]) });
        }
    };

    const handleCoverChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            handleFieldChange('cover', await fileToBase64(e.target.files[0]));
        }
    }

    const handleGenerateCover = async () => {
        if (!editableStory.title) {
            alert(t('edit.enter_title_for_cover_gen'));
            return;
        }
        setIsGeneratingCover(true);
        try {
            const generatedCover = await generateCoverImage(editableStory.title, editableStory.genre || "general");
            handleFieldChange('cover', generatedCover);
        } catch (error) {
            alert(t('edit.cover_gen_error'));
        } finally {
            setIsGeneratingCover(false);
        }
    };
    
    const handleParseCharacter = async () => {
        if (!rawCharDesc.trim()) return;
        setIsParsingChar(true);
        try {
            const parsed = await parseCharacterDescription(rawCharDesc, lang);
            setNewCharacter(prev => ({ ...prev, ...parsed }));
        } catch (error) {
            alert(t('edit.character_parse_error'));
        } finally {
            setIsParsingChar(false);
        }
    };

    const addCharacter = () => {
        if (newCharacter.name && newCharacter.avatar) {
            const char: Character = { ...newCharacter, id: Date.now().toString() };
            setEditableStory({ ...editableStory, characters: [...editableStory.characters, char] });
            setNewCharacter({ name: '', avatar: '', personality: '', appearance: '', communicationStyle: '' });
            setRawCharDesc('');
        }
    };

    const removeCharacter = (id: string) => {
        setEditableStory({ ...editableStory, characters: editableStory.characters.filter(c => c.id !== id) });
    };

    const handleFieldChange = (field: keyof Story, value: any) => {
      setEditableStory(prev => ({ ...prev, [field]: value }));
    };

    return (
        <div className="p-4 sm:p-6 md:p-8 max-w-5xl mx-auto animate-view-change">
            <header className="flex justify-between items-center mb-8">
                <button onClick={onBack} className="flex items-center space-x-2 text-[--text-primary] hover:text-[--accent] transition-colors p-2 rounded-md -ml-2">
                    <ArrowLeftIcon className="w-5 h-5" />
                    <span>{t('buttons.back_to_menu')}</span>
                </button>
                <div className="text-sm text-[--text-secondary] flex items-center gap-2">
                    {saveStatus === 'saving' && <><div className="w-4 h-4 border-2 border-t-transparent border-[--accent] rounded-full animate-spin"></div>{t('edit.saving')}</>}
                    {saveStatus === 'saved' && <><CheckIcon className="w-5 h-5 text-green-500"/>{t('edit.all_changes_saved')}</>}
                    {saveStatus === 'unsaved' && <>{t('edit.unsaved_changes')}</>}
                </div>
            </header>
            
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-1 space-y-6">
                    <h1 className="text-3xl font-bold text-[--text-primary] mb-2">{t('edit.editing_title')}</h1>
                    <div className="space-y-2">
                        <label className="text-lg font-semibold text-[--text-primary]">{t('edit.cover')}</label>
                        <div className="w-full aspect-[3/4] object-cover rounded-lg shadow-md border border-[--border] bg-[--bg-secondary] flex items-center justify-center">
                            <img src={editableStory.cover} alt={t('edit.cover_alt')} className="w-full h-full object-cover rounded-lg" onError={(e) => e.currentTarget.src = DEFAULT_COVER_SVG} />
                        </div>
                        <input type="file" accept="image/*" ref={coverInputRef} onChange={handleCoverChange} className="hidden"/>
                        <div className="flex gap-2">
                            <AppButton onClick={() => coverInputRef.current?.click()} variant="secondary" className="flex-1">{t('buttons.upload')}</AppButton>
                            <AppButton onClick={handleGenerateCover} disabled={isGeneratingCover} variant="secondary" className="flex-1 flex items-center justify-center gap-2">
                                {isGeneratingCover ? t('buttons.generating') : <><SparklesIcon className="w-5 h-5"/>{t('buttons.generate_ai')}</>}
                            </AppButton>
                        </div>
                    </div>
                    <div className="space-y-2">
                        <label htmlFor="storyTitle" className="text-lg font-semibold text-[--text-primary]">{t('edit.story_title')}</label>
                        <input id="storyTitle" type="text" placeholder={t('edit.story_title_placeholder')} value={editableStory.title} onChange={(e) => handleFieldChange('title', e.target.value)} className="w-full p-3 bg-[--bg-secondary] border border-[--border] rounded-md focus:ring-2 focus:ring-[--accent] focus:outline-none"/>
                    </div>
                    <div className="space-y-2">
                        <label htmlFor="genre" className="text-lg font-semibold text-[--text-primary]">{t('edit.genre')}</label>
                        <input id="genre" type="text" placeholder={t('edit.genre_placeholder')} value={editableStory.genre} onChange={(e) => handleFieldChange('genre', e.target.value)} className="w-full p-3 bg-[--bg-secondary] border border-[--border] rounded-md focus:ring-2 focus:ring-[--accent] focus:outline-none"/>
                    </div>
                </div>

                <div className="lg:col-span-2 space-y-8">
                     <div>
                        <label htmlFor="initialText" className="block text-lg font-semibold text-[--text-primary] mb-2">{t('edit.starting_prompt')}</label>
                        <textarea id="initialText" placeholder={t('edit.starting_prompt_placeholder')} value={editableStory.initialText} onChange={(e) => handleFieldChange('initialText', e.target.value)} className="w-full p-3 bg-[--bg-secondary] border border-[--border] rounded-md h-40 focus:ring-2 focus:ring-[--accent] focus:outline-none"/>
                    </div>
                     <div>
                        <h2 className="text-xl font-bold text-[--text-primary] mb-4">{t('edit.ai_rules_section')}</h2>
                        <div className="space-y-3">
                            {(['user_driven', 'balanced', 'creative_freedom'] as const).map(rule => (
                                <div key={rule} onClick={() => handleFieldChange('aiRules', rule)} className={`p-4 border rounded-lg cursor-pointer transition-all ${editableStory.aiRules === rule ? 'border-[--accent] ring-2 ring-[--accent] ring-offset-2 ring-offset-[--bg-primary]' : 'border-[--border] hover:border-[--text-secondary]'}`}>
                                    <p className="font-semibold text-[--text-primary]">{t(`edit.ai_rule_${rule}`)}</p>
                                    <p className="text-sm text-[--text-secondary]">{t(`edit.ai_rule_${rule}_desc`)}</p>
                                </div>
                            ))}
                        </div>
                    </div>
                    <div>
                        <h2 className="text-2xl font-bold text-[--text-primary] mb-4">{t('edit.characters')}</h2>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                            {editableStory.characters.map(char => (
                                <div key={char.id} className="bg-[--bg-secondary] p-4 rounded-lg border border-[--border] flex items-start space-x-4">
                                    <img src={char.avatar} alt={char.name} className="w-16 h-16 rounded-full object-cover border-2 border-[--border] flex-shrink-0"/>
                                    <div className="flex-1 overflow-hidden">
                                        <p className="font-bold text-[--text-primary] truncate">{char.name}</p>
                                        <p className="text-sm text-[--text-secondary] truncate">{char.personality}</p>
                                    </div>
                                    <button onClick={() => removeCharacter(char.id)} className="text-[--text-secondary] hover:text-red-500 transition-colors p-1"><TrashIcon className="w-5 h-5"/></button>
                                </div>
                            ))}
                        </div>
                        <div className="p-4 border-2 border-dashed border-[--border] rounded-lg space-y-4">
                            <h3 className="text-lg font-semibold text-[--text-primary]">{t('edit.add_character')}</h3>
                            <div className="flex items-center space-x-4">
                                <input type="file" accept="image/*" ref={avatarInputRef} onChange={handleCharacterAvatarChange} className="hidden"/>
                                <button onClick={() => avatarInputRef.current?.click()} className="w-16 h-16 rounded-full border-2 border-dashed border-[--border] flex items-center justify-center text-[--text-secondary] flex-shrink-0 bg-cover bg-center" style={{backgroundImage: `url(${newCharacter.avatar})`}}>
                                    {!newCharacter.avatar && <PlusIcon/>}
                                </button>
                                <input type="text" placeholder={t('edit.character_name_placeholder')} value={newCharacter.name} onChange={e => setNewCharacter({...newCharacter, name: e.target.value})} className="flex-1 p-2 bg-[--bg-primary] border border-[--border] rounded-md"/>
                            </div>
                            <textarea placeholder={t('edit.raw_desc_placeholder')} value={rawCharDesc} onChange={e => setRawCharDesc(e.target.value)} className="w-full p-2 bg-[--bg-primary] border border-[--border] rounded-md h-24" />
                            <AppButton onClick={handleParseCharacter} disabled={isParsingChar || !rawCharDesc.trim()} variant="secondary" className="w-full flex items-center justify-center gap-2">
                                {isParsingChar ? t('buttons.analyzing') : <><SparklesIcon className="w-5 h-5"/>{t('buttons.analyze_ai')}</>}
                            </AppButton>
                            <input placeholder={t('edit.personality_placeholder')} value={newCharacter.personality} onChange={e => setNewCharacter({...newCharacter, personality: e.target.value})} className="w-full p-2 bg-[--bg-primary] border border-[--border] rounded-md"/>
                            <input placeholder={t('edit.appearance_placeholder')} value={newCharacter.appearance} onChange={e => setNewCharacter({...newCharacter, appearance: e.target.value})} className="w-full p-2 bg-[--bg-primary] border border-[--border] rounded-md"/>
                            <input placeholder={t('edit.communication_style_placeholder')} value={newCharacter.communicationStyle} onChange={e => setNewCharacter({...newCharacter, communicationStyle: e.target.value})} className="w-full p-2 bg-[--bg-primary] border border-[--border] rounded-md"/>
                            <AppButton onClick={addCharacter} className="w-full">{t('buttons.add_character')}</AppButton>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

const StoryView = ({ story, onBack, onUpdateStory }: { story: Story; onBack: () => void; onUpdateStory: (updatedStory: Story) => void; }) => {
    const { t, lang } = useLocalization();
    const { settings } = useSettings();
    const [userInput, setUserInput] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [editingBlock, setEditingBlock] = useState<{ id: string, text: string } | null>(null);
    const [regeneratingBlockId, setRegeneratingBlockId] = useState<string | null>(null);
    const contentEndRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
       if (settings.autoScroll) {
            contentEndRef.current?.scrollIntoView({ behavior: 'smooth' });
       }
    }, [story.content, isLoading, settings.autoScroll]);

    const handleGenerate = async () => {
        if (!userInput.trim() || isLoading) return;
        setIsLoading(true);
        const newContentText = await generateStoryContent(story, userInput, lang, settings.aiTemperature, settings.responseLength);
        const newBlock: StoryBlock = { 
            id: Date.now().toString(), 
            text: newContentText,
            history: [newContentText],
            currentHistoryIndex: 0
        };
        onUpdateStory({ ...story, content: [...story.content, newBlock] });
        setUserInput('');
        setIsLoading(false);
    };

    const handleRegenerate = async (blockId: string) => {
        setRegeneratingBlockId(blockId);
        const newText = await regenerateStoryBlock(story, blockId, lang);
        
        if (blockId === 'initial') {
            onUpdateStory({ ...story, initialText: newText });
        } else {
            onUpdateStory({
                ...story,
                content: story.content.map(b => {
                    if (b.id === blockId) {
                        const newHistory = [...b.history, newText];
                        return { ...b, text: newText, history: newHistory, currentHistoryIndex: newHistory.length - 1 };
                    }
                    return b;
                })
            });
        }
        setRegeneratingBlockId(null);
    };

    const handleHistoryChange = (blockId: string, direction: 'prev' | 'next') => {
        onUpdateStory({
            ...story,
            content: story.content.map(b => {
                if (b.id === blockId) {
                    const newIndex = direction === 'prev' ? b.currentHistoryIndex - 1 : b.currentHistoryIndex + 1;
                    return { ...b, text: b.history[newIndex], currentHistoryIndex: newIndex };
                }
                return b;
            })
        });
    };

    const handleDeleteBlock = (blockId: string) => {
        onUpdateStory({ ...story, content: story.content.filter(b => b.id !== blockId) });
    };

    const handleSaveEdit = () => {
        if (!editingBlock) return;
        if (editingBlock.id === 'initial') {
            onUpdateStory({ ...story, initialText: editingBlock.text });
        } else {
            onUpdateStory({ ...story, content: story.content.map(b => b.id === editingBlock.id ? { ...b, text: editingBlock.text } : b) });
        }
        setEditingBlock(null);
    };
    
    const fontClasses = { 'serif': 'font-serif', 'sans-serif': 'font-sans', 'monospace': 'font-mono' };

    const renderBlockActions = (id: string, text: string, block?: StoryBlock) => (
        <div className="flex justify-end items-center gap-1 mt-2 opacity-0 group-hover:opacity-100 transition-opacity focus-within:opacity-100">
            {block && block.history.length > 1 && (
                <div className="flex items-center bg-[--bg-secondary] rounded-full mr-auto">
                    <button onClick={() => handleHistoryChange(block.id, 'prev')} disabled={block.currentHistoryIndex === 0} className="p-1.5 text-[--text-secondary] disabled:opacity-25" title={t('buttons.previous_version')}><ChevronLeftIcon className="w-5 h-5"/></button>
                    <span className="text-xs text-[--text-secondary] px-1">{block.currentHistoryIndex + 1}/{block.history.length}</span>
                    <button onClick={() => handleHistoryChange(block.id, 'next')} disabled={block.currentHistoryIndex === block.history.length - 1} className="p-1.5 text-[--text-secondary] disabled:opacity-25" title={t('buttons.next_version')}><ChevronRightIcon className="w-5 h-5"/></button>
                </div>
            )}
            <button onClick={() => handleRegenerate(id)} className="p-1.5 rounded-full bg-[--bg-secondary] text-[--text-secondary] hover:text-[--accent] transition-colors" title={t('buttons.regenerate')}><ArrowPathIcon className="w-5 h-5"/></button>
            <button onClick={() => setEditingBlock({ id, text })} className="p-1.5 rounded-full bg-[--bg-secondary] text-[--text-secondary] hover:text-[--accent] transition-colors" title={t('buttons.edit')}><PencilIcon className="w-5 h-5"/></button>
            {id !== 'initial' && <button onClick={() => handleDeleteBlock(id)} className="p-1.5 rounded-full bg-[--bg-secondary] text-[--text-secondary] hover:text-red-500 transition-colors" title={t('buttons.delete')}><TrashIcon className="w-5 h-5"/></button>}
        </div>
    );

    return (
        <div className="flex flex-col h-screen animate-view-change">
            <header className="flex items-center p-4 border-b border-[--border] sticky top-0 bg-[--bg-primary]/80 backdrop-blur-sm z-10">
                <button onClick={onBack} className="p-2 rounded-full hover:bg-[--bg-secondary] transition-colors"><ArrowLeftIcon className="w-6 h-6 text-[--text-primary]"/></button>
                <img src={story.cover} alt={story.title} className="w-10 h-10 rounded-md object-cover ml-4"/>
                <div className="ml-4 overflow-hidden">
                    <h1 className="text-xl font-bold text-[--text-primary] truncate">{story.title || t('edit.unnamed_story')}</h1>
                    <p className="text-sm text-[--text-secondary] truncate">{story.genre}</p>
                </div>
            </header>
            <main className="flex-1 overflow-y-auto p-4 sm:p-6 md:p-8">
                <div className="max-w-3xl mx-auto space-y-4" style={{ fontSize: `${settings.fontSize}px`, lineHeight: settings.lineHeight }}>
                    {/* Initial Text Block */}
                    <div className="group">
                        {editingBlock?.id === 'initial' ? (
                             <div className="space-y-2">
                                <textarea value={editingBlock.text} onChange={(e) => setEditingBlock({ ...editingBlock, text: e.target.value })} className={`${fontClasses[settings.fontStyle]} w-full p-2 bg-[--bg-secondary] border border-[--border] rounded-md h-40`}/>
                                <div className="flex items-center justify-end space-x-2">
                                    <button onClick={() => setEditingBlock(null)} className="p-2 text-[--text-secondary] hover:bg-[--bg-secondary] rounded-full"><XMarkIcon className="w-5 h-5"/></button>
                                    <button onClick={handleSaveEdit} className="p-2 text-green-500 hover:bg-[--bg-secondary] rounded-full"><CheckIcon className="w-5 h-5"/></button>
                                </div>
                            </div>
                        ) : (
                            <>
                                <p className={`${fontClasses[settings.fontStyle]} text-[--text-primary] whitespace-pre-wrap leading-relaxed border-l-4 border-[--accent] pl-4 italic`}>
                                     {regeneratingBlockId === 'initial' ? t('story.regenerating') : story.initialText}
                                </p>
                                {renderBlockActions('initial', story.initialText)}
                            </>
                        )}
                    </div>

                    {story.content.map((block) => (
                        <React.Fragment key={block.id}>
                         <hr className="border-t border-[--border] border-dashed my-4" />
                        <div className="group">
                            {editingBlock?.id === block.id ? (
                                <div className="space-y-2">
                                    <textarea value={editingBlock.text} onChange={(e) => setEditingBlock({ ...editingBlock, text: e.target.value })} className={`${fontClasses[settings.fontStyle]} w-full p-2 bg-[--bg-secondary] border border-[--border] rounded-md h-40`}/>
                                    <div className="flex items-center justify-end space-x-2">
                                        <button onClick={() => setEditingBlock(null)} className="p-2 text-[--text-secondary] hover:bg-[--bg-secondary] rounded-full"><XMarkIcon className="w-5 h-5"/></button>
                                        <button onClick={handleSaveEdit} className="p-2 text-green-500 hover:bg-[--bg-secondary] rounded-full"><CheckIcon className="w-5 h-5"/></button>
                                    </div>
                                </div>
                            ) : (
                                <>
                                    <p className={`${fontClasses[settings.fontStyle]} text-[--text-primary] whitespace-pre-wrap leading-relaxed`}>{regeneratingBlockId === block.id ? t('story.regenerating') : block.text}</p>
                                    {renderBlockActions(block.id, block.text, block)}
                                </>
                            )}
                        </div>
                        </React.Fragment>
                    ))}
                     {isLoading && (
                        <div className="flex items-center space-x-3 text-[--text-secondary]">
                            <div className="w-5 h-5 border-2 border-t-transparent border-[--accent] rounded-full animate-spin"></div>
                            <span>{t('story.weaving_next_part')}</span>
                        </div>
                    )}
                    <div ref={contentEndRef} />
                </div>
            </main>
            <footer className="p-4 border-t border-[--border] sticky bottom-0 bg-[--bg-primary]">
                <div className="max-w-3xl mx-auto flex items-center space-x-3">
                    <input type="text" value={userInput} onChange={(e) => setUserInput(e.target.value)} placeholder={t('story.prompt_placeholder')} className="flex-1 p-3 bg-[--bg-secondary] border border-[--border] rounded-full focus:ring-2 focus:ring-[--accent] focus:outline-none" onKeyPress={(e) => e.key === 'Enter' && handleGenerate()} />
                    <button onClick={handleGenerate} disabled={isLoading || !userInput.trim()} className="p-3 bg-[--accent] text-[--bg-primary] rounded-full disabled:opacity-50 transition-transform hover:scale-110 active:scale-100"><PaperAirplaneIcon className="w-6 h-6"/></button>
                </div>
            </footer>
        </div>
    );
};


// --- MAIN APP COMPONENT ---
function AppContent() {
    type View = 'home' | 'edit' | 'story';
    
    const [stories, setStories, isDBLoading] = useIndexedDBStorage<Story[]>([]);
    const [currentView, setCurrentView] = useState<View>('home');
    const [activeStoryId, setActiveStoryId] = useState<string | null>(null);
    const [storyToDelete, setStoryToDelete] = useState<string | null>(null);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [isAssistantOpen, setIsAssistantOpen] = useState(false);
    const { settings } = useSettings();
    const { theme } = useTheme();
    const { t } = useLocalization();

    useEffect(() => {
        document.documentElement.className = `${themes[theme]} ${settings.highContrast ? 'high-contrast' : ''}`;
    }, [theme, settings.highContrast]);

    const handleCreateStory = useCallback(() => {
        const newStory: Story = {
            id: Date.now().toString(), title: t('edit.new_story_default_title'), cover: DEFAULT_COVER_SVG, genre: '',
            initialText: '', characters: [], content: [], aiRules: 'balanced',
        };
        setStories(prev => [newStory, ...prev]);
        setActiveStoryId(newStory.id);
        setCurrentView('edit');
    }, [setStories, t]);
    
    const handleSaveStory = useCallback((updatedStory: Story) => {
        setStories(prev => prev.map(s => s.id === updatedStory.id ? updatedStory : s));
    }, [setStories]);

    const handleConfirmDelete = () => {
        if (storyToDelete) {
            setStories(prev => prev.filter(s => s.id !== storyToDelete));
            setStoryToDelete(null);
        }
    };
    
    const activeStory = useMemo(() => stories.find(s => s.id === activeStoryId), [stories, activeStoryId]);

    const handleExport = (format: 'txt' | 'md') => {
        if (!activeStory) return;
        const { title, initialText, content } = activeStory;
        let fileContent = format === 'md' ? `# ${title}\n\n` : `${title}\n\n`;
        fileContent += initialText + '\n\n';
        content.forEach(block => {
            fileContent += block.text + '\n\n';
        });

        const blob = new Blob([fileContent], { type: format === 'md' ? 'text/markdown' : 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${title.replace(/\s+/g, '_') || 'story'}.${format}`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const handleExportAll = () => {
        const jsonContent = JSON.stringify(stories, null, 2);
        const blob = new Blob([jsonContent], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `ai_story_weaver_library_${new Date().toISOString().split('T')[0]}.json`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const renderContent = () => {
        if (isDBLoading) {
            return (
                <div className="flex items-center justify-center h-screen">
                    <div className="w-12 h-12 border-4 border-t-transparent border-[--accent] rounded-full animate-spin"></div>
                </div>
            );
        }
        switch(currentView) {
            case 'edit':
                return activeStory ? <EditStoryView story={activeStory} onSave={handleSaveStory} onBack={() => setCurrentView('home')} /> : null;
            case 'story':
                return activeStory ? <StoryView story={activeStory} onBack={() => setCurrentView('home')} onUpdateStory={handleSaveStory}/> : null;
            case 'home':
            default:
                return <HomePage 
                    stories={stories} 
                    onCreate={handleCreateStory} 
                    onSelectStory={(id) => { setActiveStoryId(id); setCurrentView('story'); }} 
                    onEditStory={(id) => { setActiveStoryId(id); setCurrentView('edit'); }}
                    onDeleteStory={(id) => setStoryToDelete(id)}
                />;
        }
    };

    return (
        <div className="bg-[--bg-primary] text-[--text-primary] min-h-screen font-sans">
            <ThemeStyles />
            <div className="fixed top-4 right-4 z-50 flex gap-2">
                 {currentView === 'home' && stories.length > 0 && (
                    <button
                        onClick={handleExportAll}
                        className="p-2.5 rounded-full bg-[--bg-secondary] border border-[--border] text-[--text-primary] shadow-md hover:opacity-80 transition-all"
                        aria-label={t('buttons.export_all')}
                    >
                        <ArchiveBoxIcon className="w-6 h-6"/>
                    </button>
                )}
                 <button
                    onClick={() => setIsAssistantOpen(true)}
                    className="p-2.5 rounded-full bg-[--bg-secondary] border border-[--border] text-[--text-primary] shadow-md hover:opacity-80 transition-all"
                    aria-label={t('assistant.title')}
                >
                    <AIAssistantIcon className="w-6 h-6"/>
                </button>
                <button
                    onClick={() => setIsSettingsOpen(true)}
                    className="p-2.5 rounded-full bg-[--bg-secondary] border border-[--border] text-[--text-primary] shadow-md hover:opacity-80 transition-all"
                    aria-label={t('settings.title')}
                >
                    <SettingsIcon className="w-6 h-6"/>
                </button>
            </div>
            
            {activeStory && currentView === 'story' && (
                <div className="fixed top-4 left-4 z-50 flex gap-2">
                     <button onClick={() => handleExport('txt')} className="p-2.5 rounded-full bg-[--bg-secondary] border border-[--border] text-[--text-primary] shadow-md hover:opacity-80 transition-all" aria-label={t('buttons.export_txt')}>
                         <DocumentTextIcon className="w-6 h-6"/>
                     </button>
                </div>
            )}

            {renderContent()}
            <ConfirmationModal 
                isOpen={!!storyToDelete} 
                onConfirm={handleConfirmDelete} 
                onCancel={() => setStoryToDelete(null)}
                title={t('modals.delete_story_title')}
                message={t('modals.delete_confirmation_message')}
            />
            <SettingsModal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
            <AIAssistantModal isOpen={isAssistantOpen} onClose={() => setIsAssistantOpen(false)} />
        </div>
    );
}

export default function App() {
    return (
        <LocalizationProvider>
            <SettingsProvider>
                <ThemeProvider>
                    <AppContent />
                </ThemeProvider>
            </SettingsProvider>
        </LocalizationProvider>
    );
}