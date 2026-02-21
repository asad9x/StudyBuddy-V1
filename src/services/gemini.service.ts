import { Injectable } from '@angular/core';
import { GoogleGenAI, GenerateContentResponse, Type } from '@google/genai';

export interface GroundingSource {
  uri: string;
  title: string;
}

@Injectable({
  providedIn: 'root',
})
export class GeminiService {
  private ai: GoogleGenAI;
  private readonly systemInstruction = "You are StudyBuddy, a friendly and helpful AI study assistant. Your goal is to help students understand their course material. Based on the provided document content, answer the user's questions clearly and concisely. If asked to summarize, provide a succinct overview. If asked for a quiz, generate a few multiple-choice questions with answers at the end.";
  private readonly webSystemInstruction = "You are StudyBuddy, a friendly and helpful AI study assistant. Your goal is to help students research topics using up-to-date information from the web. Answer the user's questions clearly and concisely, relying on the provided Google Search results. Be objective and factual.";

  constructor() {
    if (!process.env.API_KEY) {
      throw new Error('API_KEY environment variable not set.');
    }
    this.ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  }

  async generateContentWithFile(prompt: string, base64Content: string, mimeType: string): Promise<string> {
    try {
      const filePart = {
        inlineData: {
          data: base64Content,
          mimeType: mimeType,
        },
      };
      const textPart = { text: prompt };

      const response: GenerateContentResponse = await this.ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: { parts: [filePart, textPart] },
        config: {
          systemInstruction: this.systemInstruction,
        },
      });

      if (response && response.text) {
        return response.text;
      } else {
        throw new Error('Received an empty response from the AI.');
      }
    } catch (error) {
      console.error('Error generating content:', error);
      if (error instanceof Error) {
        throw new Error(`Failed to get response from AI: ${error.message}`);
      }
      throw new Error('An unknown error occurred while communicating with the AI.');
    }
  }

  async generateContentWithTextContext(prompt: string, context: string): Promise<string> {
    try {
        const contextPart = { text: `CONTEXT:\n${context}` };
        const promptPart = { text: `\n\nPROMPT:\n${prompt}` };

        const response: GenerateContentResponse = await this.ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: { parts: [contextPart, promptPart] },
            config: {
                systemInstruction: this.systemInstruction,
            },
        });
        
        if (response && response.text) {
            return response.text;
        } else {
            throw new Error('Received an empty response from the AI.');
        }
    } catch (error) {
        console.error('Error generating content with text context:', error);
        if (error instanceof Error) {
            throw new Error(`Failed to get response from AI: ${error.message}`);
        }
        throw new Error('An unknown error occurred while communicating with the AI.');
    }
  }

  async generateContentWithWebSearch(prompt: string): Promise<{ text: string, sources: GroundingSource[] }> {
    try {
      const response: GenerateContentResponse = await this.ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
          systemInstruction: this.webSystemInstruction,
        },
      });
      
      const text = response.text;
      const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
      let sources: GroundingSource[] = [];
      if (groundingChunks) {
        sources = groundingChunks
          .map((chunk: any) => chunk.web)
          .filter((source: any) => source?.uri && source?.title);
      }

      if (text) {
        return { text, sources };
      } else {
        throw new Error('Received an empty response from the AI.');
      }

    } catch (error) {
      console.error('Error generating content with web search:', error);
      if (error instanceof Error) {
        throw new Error(`Failed to get response from AI: ${error.message}`);
      }
      throw new Error('An unknown error occurred while communicating with the AI.');
    }
  }

  async generateFlashcards(base64Content: string, mimeType: string): Promise<string> {
    try {
      const filePart = {
        inlineData: { data: base64Content, mimeType: mimeType },
      };
      const textPart = { text: 'Generate a set of 10-15 flashcards from this document. Each card must have a "question" (a key term or concept) and an "answer" (its definition or explanation).' };
      
      const schema = {
        type: Type.OBJECT,
        properties: {
            flashcards: {
                type: Type.ARRAY,
                items: {
                    type: Type.OBJECT,
                    properties: {
                        question: { type: Type.STRING, description: 'The term or question for the front of the flashcard.' },
                        answer: { type: Type.STRING, description: 'The definition or answer for the back of the flashcard.' }
                    },
                    required: ['question', 'answer']
                }
            }
        },
        required: ['flashcards']
      };

      const response: GenerateContentResponse = await this.ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: { parts: [filePart, textPart] },
        config: {
          responseMimeType: 'application/json',
          responseSchema: schema,
          systemInstruction: this.systemInstruction,
        }
      });
      
      if (response && response.text) {
        return response.text;
      } else {
        throw new Error('Received an empty response from the AI when generating flashcards.');
      }
    } catch (error) {
       console.error('Error generating flashcards:', error);
      if (error instanceof Error) {
        throw new Error(`Failed to generate flashcards: ${error.message}`);
      }
      throw new Error('An unknown error occurred while generating flashcards.');
    }
  }

  async generateFlashcardsWithTextContext(context: string): Promise<string> {
    try {
      const contextPart = { text: context };
      const promptPart = { text: 'Generate a set of 10-15 flashcards from this document. Each card must have a "question" (a key term or concept) and an "answer" (its definition or explanation).' };
      
      const schema = {
        type: Type.OBJECT,
        properties: {
            flashcards: {
                type: Type.ARRAY,
                items: {
                    type: Type.OBJECT,
                    properties: {
                        question: { type: Type.STRING, description: 'The term or question for the front of the flashcard.' },
                        answer: { type: Type.STRING, description: 'The definition or answer for the back of the flashcard.' }
                    },
                    required: ['question', 'answer']
                }
            }
        },
        required: ['flashcards']
      };

      const response: GenerateContentResponse = await this.ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: { parts: [contextPart, promptPart] },
        config: {
          responseMimeType: 'application/json',
          responseSchema: schema,
          systemInstruction: this.systemInstruction,
        }
      });
      
      if (response && response.text) {
        return response.text;
      } else {
        throw new Error('Received an empty response from the AI when generating flashcards.');
      }
    } catch (error) {
       console.error('Error generating flashcards with text context:', error);
      if (error instanceof Error) {
        throw new Error(`Failed to generate flashcards: ${error.message}`);
      }
      throw new Error('An unknown error occurred while generating flashcards.');
    }
  }
}