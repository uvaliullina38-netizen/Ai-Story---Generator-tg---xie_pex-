export interface Character {
  id: string;
  name: string;
  avatar: string; // base64 string
  personality: string;
  appearance: string;
  communicationStyle: string;
}

export interface StoryBlock {
  id: string;
  text: string;
  history: string[]; // For regeneration history
  currentHistoryIndex: number;
}

export type AIRule = 'user_driven' | 'balanced' | 'creative_freedom';

export interface Story {
  id: string;
  title: string;
  cover: string; // base64 string
  genre: string;
  initialText: string;
  characters: Character[];
  content: StoryBlock[]; // Array of generated paragraphs
  aiRules: AIRule;
}