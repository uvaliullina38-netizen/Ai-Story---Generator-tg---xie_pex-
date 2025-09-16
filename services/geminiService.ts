import { GoogleGenAI, Type } from "@google/genai";
import type { Story, Character, AIRule } from '../types';

if (!process.env.API_KEY) {
  console.warn("API_KEY environment variable not set. AI features will not work.");
}

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY! });

function buildCharacterDescriptions(characters: Character[]): string {
  if (characters.length === 0) {
    return "No specific characters are defined for this story.";
  }
  return characters.map(char => 
    `Character Name: ${char.name}\n` +
    `Appearance: ${char.appearance}\n` +
    `Personality: ${char.personality}\n` +
    `Communication Style: ${char.communicationStyle}`
  ).join('\n\n---\n\n');
}

const getAIRulesInstruction = (rule: AIRule, lang: 'ru' | 'en'): string => {
    const rules = {
        ru: {
            user_driven: "Инструкция для AI: Строго придерживайся предоставленного сюжета и инструкций пользователя. Не вводи значительных отклонений или неожиданных поворотов, если об этом не попросят.",
            balanced: "Инструкция для AI: Следуй сюжету, но не стесняйся обогащать повествование описательными деталями, диалогами и второстепенными действиями, которые соответствуют общему тону.",
            creative_freedom: "Инструкция для AI: У тебя есть творческая свобода. Можешь вводить неожиданные повороты сюжета, новых второстепенных персонажей или события, которые делают историю более интересной, даже если они не были прямо указаны."
        },
        en: {
            user_driven: "AI Instruction: Strictly adhere to the provided plot and user instructions. Do not introduce major deviations or surprising twists unless asked.",
            balanced: "AI Instruction: Follow the plot, but feel free to enrich the narrative with descriptive details, dialogue, and minor actions that fit the tone.",
            creative_freedom: "AI Instruction: You have creative freedom. You can introduce surprising plot twists, new minor characters, or events that make the story more compelling, even if not explicitly prompted."
        }
    };
    return rules[lang][rule] || rules[lang]['balanced'];
};

const generatePrompt = (story: Story, instruction: string, lang: 'ru' | 'en' = 'en', responseLength: 'short' | 'medium' | 'long' = 'medium'): string => {
  const titles = {
    ru: {
      assistant: "Ты — творческий ассистент по написанию историй. Твоя задача — продолжить историю, основываясь на предоставленных деталях.",
      storyTitle: "Название истории",
      genre: "Жанр",
      notSpecified: "Не указан",
      characters: "Персонажи в этой истории",
      existingContent: "Существующий контент истории (прочти для контекста)",
      userInstruction: "Следующая инструкция от пользователя",
      lengthInstruction: {
        short: "Напиши короткий абзац.",
        medium: "Напиши абзац средней длины.",
        long: "Напиши длинный, подробный абзац."
      },
      instruction: "Теперь, продолжи историю, основываясь на всей информации выше. Пиши только следующую часть истории. Не повторяй инструкции или контекст в своем ответе. Просто предоставь новый контент истории."
    },
    en: {
        assistant: "You are a creative writing assistant. Your task is to continue a story based on the provided details.",
        storyTitle: "Story Title",
        genre: "Genre",
        notSpecified: "Not specified",
        characters: "Characters in this story",
        existingContent: "Existing Story Content (read this for context)",
        userInstruction: "User's Next Instruction",
        lengthInstruction: {
            short: "Write a short paragraph.",
            medium: "Write a medium-length paragraph.",
            long: "Write a long, detailed paragraph."
        },
        instruction: "Now, continue the story based on all the information above. Write only the next part of the story. Do not repeat the instructions or the context in your response. Just provide the new story content."
    }
  };
  const t = titles[lang];
  const aiRuleInstruction = getAIRulesInstruction(story.aiRules, lang);

  return `
    ${t.assistant}
    ${aiRuleInstruction}

    **${t.storyTitle}:** ${story.title}
    **${t.genre}:** ${story.genre || t.notSpecified}

    **${t.characters}:**
    ${buildCharacterDescriptions(story.characters)}

    **${t.existingContent}:**
    ${story.initialText}
    ${story.content.map(block => block.text).join('\n\n')}

    **${t.userInstruction}:**
    ${instruction}
    ${t.lengthInstruction[responseLength]}

    ---
    ${t.instruction}
  `;
};

export const generateStoryContent = async (story: Story, userPrompt: string, lang: 'ru' | 'en', temperature: number, responseLength: 'short' | 'medium' | 'long'): Promise<string> => {
  try {
    const fullPrompt = generatePrompt(story, userPrompt, lang, responseLength);
    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: fullPrompt,
        config: { temperature }
    });
    
    return response.text;
  } catch (error) {
    console.error("Error generating story content:", error);
    const errorMessage = lang === 'ru' 
      ? "Извините, при попытке продолжить историю произошла ошибка. Пожалуйста, попробуйте еще раз."
      : "I'm sorry, I encountered an error while trying to continue the story. Please try again.";
    return errorMessage;
  }
};

export const regenerateStoryBlock = async (story: Story, blockIdToRegenerate: string, lang: 'ru' | 'en'): Promise<string> => {
  try {
    const blockIndex = story.content.findIndex(b => b.id === blockIdToRegenerate);
    if (blockIndex === -1 && blockIdToRegenerate !== 'initial') {
      throw new Error("Block not found");
    }
    
    const isInitial = blockIdToRegenerate === 'initial';
    const storyContext: Story = {
      ...story,
      content: isInitial ? [] : story.content.slice(0, blockIndex)
    };
    
    const instruction = lang === 'ru'
      ? isInitial 
        ? "Основываясь на названии, жанре и персонажах, напиши альтернативное начало для этой истории."
        : "Основываясь на истории до этого момента, предложи альтернативную версию для последнего абзаца. История должна продолжаться с того места, где она остановилась перед этим последним абзацем."
      : isInitial
        ? "Based on the title, genre, and characters, write an alternative opening for this story."
        : "Based on the story so far, provide an alternative version for the last paragraph. The story should continue from where it left off before that last paragraph.";

    const fullPrompt = generatePrompt(storyContext, instruction, lang);
    
    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: fullPrompt,
    });
    
    return response.text;
  } catch (error) {
    console.error("Error regenerating story block:", error);
    const errorMessage = lang === 'ru'
        ? "Извините, не удалось перегенерировать этот фрагмент. Пожалуйста, попробуйте еще раз."
        : "I'm sorry, I couldn't regenerate this part. Please try again.";
    return errorMessage;
  }
};


export const generateCoverImage = async (title: string, genre: string): Promise<string> => {
    try {
        const prompt = `Create a visually stunning book cover for a story titled "${title}". The genre is ${genre}. The style should be evocative, artistic, and cinematic, without any text on the cover.`;
        const response = await ai.models.generateImages({
            model: 'imagen-4.0-generate-001',
            prompt: prompt,
            config: {
              numberOfImages: 1,
              outputMimeType: 'image/jpeg',
              aspectRatio: '3:4',
            },
        });

        const base64ImageBytes: string = response.generatedImages[0].image.imageBytes;
        return `data:image/jpeg;base64,${base64ImageBytes}`;
    } catch (error) {
        console.error("Error generating cover image:", error);
        throw new Error("Failed to generate cover image.");
    }
};

export const parseCharacterDescription = async (text: string, lang: 'ru' | 'en'): Promise<{ personality: string; appearance: string; communicationStyle: string; }> => {
    const prompt = lang === 'ru'
        ? `Проанализируй следующее описание персонажа и извлеки его черты личности, физическую внешность и стиль общения. Выведи результат в формате JSON, используя ключи "personality", "appearance" и "communicationStyle". Не добавляй ничего, кроме JSON. Описание: ${text}`
        : `Analyze the following character description and extract their personality traits, physical appearance, and communication style. Output the result as JSON using the keys "personality", "appearance", and "communicationStyle". Do not add anything other than the JSON. Description: ${text}`;
    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: prompt,
            config: {
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                        personality: { type: Type.STRING },
                        appearance: { type: Type.STRING },
                        communicationStyle: { type: Type.STRING },
                    }
                }
            }
        });

        const jsonText = response.text.trim();
        return JSON.parse(jsonText);
    } catch (error) {
        console.error("Error parsing character description:", error);
        throw new Error("Failed to parse character description.");
    }
};

export const getAI_AssistantResponse = async (chatHistory: { role: 'user' | 'model', text: string }[], lang: 'ru' | 'en'): Promise<string> => {
    const systemInstruction = {
        ru: `Ты — дружелюбный и услужливый AI-ассистент для приложения "AI Story Weaver". Твоя задача — помогать пользователям, отвечая на их вопросы о приложении. Ты знаешь все о его функциях: создание историй, генерация обложек, добавление персонажей, настройки и т. д.

Если пользователь сообщает об ошибке или просит о новой функции, пойми его запрос. Затем, вместо того чтобы просто согласиться, СГЕНЕРИРУЙ ФРАГМЕНТ КОДА (React/TypeScript), который бы реализовал эту функцию или исправил ошибку. Оберни код в блок markdown (\`\`\`tsx ... \`\`\`). Объясни, что делает этот код и как он поможет. Это симуляция, ты не можешь изменять код напрямую. Твоя цель — продемонстрировать техническое решение.`,
        en: `You are a friendly and helpful AI assistant for the "AI Story Weaver" application. Your job is to assist users by answering their questions about the app. You are an expert on all its features: story creation, cover generation, character management, settings, etc.

If a user reports a bug or requests a new feature, understand their request. Then, instead of just acknowledging it, GENERATE A CODE SNIPPET (React/TypeScript) that would implement the feature or fix the bug. Wrap the code in a markdown block (\`\`\`tsx ... \`\`\`). Explain what the code does and how it helps. This is a simulation; you cannot modify the code directly. Your goal is to demonstrate a technical solution.`
    };

    const contents = chatHistory.map(entry => ({
        role: entry.role,
        parts: [{ text: entry.text }]
    }));

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: contents,
            config: {
                systemInstruction: systemInstruction[lang]
            }
        });
        return response.text;
    } catch (error) {
        console.error("Error getting AI assistant response:", error);
        return lang === 'ru' ? "Извините, у меня возникла проблема с ответом." : "I'm sorry, I'm having trouble responding right now.";
    }
};