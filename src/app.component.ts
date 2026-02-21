import { Component, ChangeDetectionStrategy, signal, inject, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { GeminiService, GroundingSource } from './services/gemini.service';

interface ChatMessage {
  id: number;
  role: 'user' | 'model';
  text: string;
  sources?: GroundingSource[];
}

interface Flashcard {
  question: string;
  answer: string;
}

interface StoredFile {
  name: string;
  content: string; // Either base64 or extracted text
  type: 'base64' | 'text';
  mimeType: string; // Original or 'text/plain'
}

interface StudyNote {
  id: number;
  text: string;
  linkedMessageId?: number;
  timestamp: string;
}

// Declare browser-specific APIs to prevent TypeScript errors.
declare var webkitSpeechRecognition: any;
declare var SpeechRecognition: any;
declare var jspdf: any;
declare var mammoth: any;
declare var XLSX: any;


@Component({
  selector: 'app-root',
  template: `
<style>
  .flashcard-container {
    perspective: 1000px;
  }
  .flashcard {
    position: relative;
    width: 100%;
    height: 100%;
    transform-style: preserve-3d;
    transition: transform 0.6s;
  }
  .flashcard.is-flipped {
    transform: rotateY(180deg);
  }
  .flashcard-face {
    position: absolute;
    width: 100%;
    height: 100%;
    backface-visibility: hidden;
    -webkit-backface-visibility: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-direction: column;
  }
  .flashcard-back {
    transform: rotateY(180deg);
  }
  .chat-bubble-actions {
    opacity: 0;
    transition: opacity 0.2s ease-in-out;
  }
  .chat-bubble-wrapper:hover .chat-bubble-actions {
    opacity: 1;
  }
</style>

<div class="flex flex-col h-screen antialiased relative">
  <!-- Header -->
  <header class="bg-white dark:bg-slate-800/50 backdrop-blur-sm p-4 border-b border-slate-200 dark:border-slate-700 shadow-sm sticky top-0 z-10">
    <div class="max-w-5xl mx-auto flex justify-between items-center">
      <div class="flex items-center gap-3">
        <i class="fas fa-graduation-cap text-2xl text-indigo-500"></i>
        <h1 class="text-2xl font-bold text-slate-800 dark:text-white">StudyBuddy</h1>
      </div>
      @if (contextMode() !== 'none') {
        <div class="flex items-center gap-4">
           <button (click)="toggleNotesPanel()" class="text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:underline">
             <i class="fas fa-book-open mr-1"></i>
             My Notes
             @if(studyNotes().length > 0) {
              <span class="ml-1 inline-flex items-center justify-center w-5 h-5 text-xs font-bold text-white bg-indigo-500 rounded-full">{{ studyNotes().length }}</span>
             }
           </button>
          @if (contextMode() === 'file') {
            <button (click)="exportAsPDF()" class="text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:underline">
              <i class="fas fa-file-pdf mr-1"></i>
              Export as PDF
            </button>
          }
          <button (click)="reset()" class="text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:underline">
            Start Over
          </button>
        </div>
      }
    </div>
  </header>

  <!-- Main Content -->
  <main class="flex-grow flex flex-col items-center justify-center p-4">
    <div class="w-full max-w-4xl h-full flex flex-col">

      @if (contextMode() === 'none') {
        <!-- Mode Selection View -->
        <div class="flex-grow flex items-center justify-center">
          <div class="text-center p-8">
            <h2 class="text-3xl font-bold mb-4">How would you like to study?</h2>
            <p class="text-slate-500 dark:text-slate-400 mb-8 max-w-2xl mx-auto">Choose between uploading your own study materials or using the power of the web for your research.</p>
            <div class="grid md:grid-cols-2 gap-6 max-w-3xl mx-auto">
              <!-- Upload File Option -->
              <div class="p-8 bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-700 text-center hover:shadow-xl hover:-translate-y-1 transition-all duration-300">
                <div class="mx-auto mb-4 w-20 h-20 rounded-full bg-indigo-100 dark:bg-indigo-900/50 flex items-center justify-center">
                  <i class="fas fa-cloud-upload-alt text-4xl text-indigo-500"></i>
                </div>
                <h3 class="text-xl font-semibold mb-2">Upload a File</h3>
                <p class="text-slate-500 dark:text-slate-400 mb-6">Supports PDF, DOCX, XLSX, CSV, text, and image files. Best for notes and textbooks.</p>
                <label for="file-upload" class="cursor-pointer inline-block bg-indigo-600 text-white font-bold py-3 px-6 rounded-lg hover:bg-indigo-700 transition-colors shadow-md">
                  Choose a File
                </label>
                <input id="file-upload" type="file" class="hidden" (change)="onFileChange($event)" accept=".pdf,.png,.jpeg,.jpg,.txt,.docx,.xlsx,.xls,.csv">
              </div>
              <!-- Web Study Option -->
              <button (click)="startWebStudy()" class="p-8 bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-700 text-center hover:shadow-xl hover:-translate-y-1 transition-all duration-300">
                <div class="mx-auto mb-4 w-20 h-20 rounded-full bg-teal-100 dark:bg-teal-900/50 flex items-center justify-center">
                  <i class="fas fa-globe text-4xl text-teal-500"></i>
                </div>
                <h3 class="text-xl font-semibold mb-2">Study from the Web</h3>
                <p class="text-slate-500 dark:text-slate-400 mb-6">Ask questions on any topic. Powered by Google Search for up-to-date info.</p>
                <span class="inline-block bg-teal-600 text-white font-bold py-3 px-6 rounded-lg hover:bg-teal-700 transition-colors shadow-md">
                  Start Web Study
                </span>
              </button>
            </div>
          </div>
        </div>
      } @else if (studyMode() === 'default' && (contextMode() === 'file' || contextMode() === 'web')) {
        <!-- Chat View -->
        <div class="flex-grow flex flex-col bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
          <div class="p-4 border-b border-slate-200 dark:border-slate-700">
            <p class="font-semibold text-slate-700 dark:text-slate-200">
              @if (contextMode() === 'file') {
                <i class="fas fa-file-alt mr-2 text-indigo-500"></i>
                Studying: <span class="text-slate-900 dark:text-white">{{ uploadedFile()?.name }}</span>
              } @else {
                <i class="fas fa-globe mr-2 text-teal-500"></i>
                Studying: <span class="text-slate-900 dark:text-white">Web Search</span>
              }
            </p>
          </div>
          <div #chatContainer class="flex-grow p-4 md:p-6 space-y-2 overflow-y-auto">
            @for (message of chatHistory(); track message.id) {
              <div class="chat-bubble-wrapper flex items-start gap-3 group" [class.flex-row-reverse]="message.role === 'user'">
                <div class="w-8 h-8 rounded-full flex items-center justify-center text-white shrink-0" [class]="message.role === 'user' ? 'bg-indigo-500' : 'bg-slate-500'">
                  <i class="fas" [class]="message.role === 'user' ? 'fa-user' : 'fa-robot'"></i>
                </div>
                <div class="max-w-xl">
                  <div class="p-4 rounded-lg" [class]="message.role === 'user' ? 'bg-indigo-500 text-white rounded-br-none' : 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-bl-none'">
                    <p class="whitespace-pre-wrap">{{ message.text }}</p>
                  </div>
                  @if (message.role === 'model' && message.sources && message.sources.length > 0) {
                    <div class="mt-2 text-xs">
                      <h4 class="font-bold text-slate-600 dark:text-slate-400 mb-1">Sources:</h4>
                      <div class="flex flex-wrap gap-2">
                        @for (source of message.sources; track source.uri) {
                          <a [href]="source.uri" target="_blank" class="bg-slate-100 dark:bg-slate-700/50 text-slate-600 dark:text-slate-300 px-2 py-1 rounded-md hover:bg-slate-200 dark:hover:bg-slate-600 transition-colors truncate max-w-xs">
                            <i class="fas fa-link text-xs mr-1"></i>
                            {{ source.title }}
                          </a>
                        }
                      </div>
                    </div>
                  }
                </div>
                <div class="chat-bubble-actions self-center px-2">
                   <button (click)="startNoteForMessage(message)" title="Add a note for this message" class="p-2 rounded-full text-slate-400 dark:text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700 hover:text-slate-600 dark:hover:text-slate-300">
                    <i class="fas fa-sticky-note"></i>
                   </button>
                </div>
              </div>
            }
            @if (isLoading()) {
              <div class="flex items-start gap-3">
                <div class="w-8 h-8 rounded-full flex items-center justify-center text-white bg-slate-500 shrink-0"><i class="fas fa-robot"></i></div>
                <div class="max-w-xl p-4 rounded-lg bg-slate-200 dark:bg-slate-700 rounded-bl-none">
                  <div class="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                    <div class="w-2 h-2 bg-slate-400 rounded-full animate-pulse"></div>
                    <div class="w-2 h-2 bg-slate-400 rounded-full animate-pulse [animation-delay:0.2s]"></div>
                    <div class="w-2 h-2 bg-slate-400 rounded-full animate-pulse [animation-delay:0.4s]"></div>
                  </div>
                </div>
              </div>
            }
          </div>
          <div class="p-4 bg-white dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700">
            @if (contextMode() === 'file') {
              <div class="flex items-center gap-2 mb-3 flex-wrap">
                <button (click)="summarizeDocument()" [disabled]="isLoading()" class="flex items-center gap-2 px-4 py-2 text-sm font-medium text-indigo-600 bg-indigo-100/50 dark:text-indigo-400 dark:bg-indigo-900/50 rounded-full hover:bg-indigo-100 dark:hover:bg-indigo-900 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"><i class="fas fa-align-left"></i><span>Summarize Document</span></button>
                <button (click)="startFlashcards()" [disabled]="isLoading()" class="flex items-center gap-2 px-4 py-2 text-sm font-medium text-indigo-600 bg-indigo-100/50 dark:text-indigo-400 dark:bg-indigo-900/50 rounded-full hover:bg-indigo-100 dark:hover:bg-indigo-900 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"><i class="fas fa-clone"></i><span>Flashcards</span></button>
                <button (click)="generatePracticeTest()" [disabled]="isLoading()" class="flex items-center gap-2 px-4 py-2 text-sm font-medium text-indigo-600 bg-indigo-100/50 dark:text-indigo-400 dark:bg-indigo-900/50 rounded-full hover:bg-indigo-100 dark:hover:bg-indigo-900 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"><i class="fas fa-question-circle"></i><span>Practice Test</span></button>
              </div>
            }
            <form class="flex items-center gap-2" (submit)="$event.preventDefault(); askQuestion(userInput)">
              <input #userInput type="text" [placeholder]="isListening() ? 'Listening...' : 'Ask a question...'" class="flex-grow bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-full py-3 px-5 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition">
              
              @if (speechRecognitionSupported) {
                <button 
                  type="button" 
                  (click)="toggleVoiceRecognition(userInput)" 
                  [disabled]="isLoading()"
                  [title]="isListening() ? 'Stop listening' : 'Ask with your voice'"
                  class="w-12 h-12 flex items-center justify-center rounded-full transition-colors duration-300 shrink-0"
                  [class.text-slate-600]="!isListening()"
                  [class.dark:text-slate-300]="!isListening()"
                  [class.bg-slate-100]="!isListening()"
                  [class.dark:bg-slate-700]="!isListening()"
                  [class.hover:bg-slate-200]="!isListening()"
                  [class.dark:hover:bg-slate-600]="!isListening()"
                  [class.bg-red-100]="isListening()"
                  [class.dark:bg-red-900/50]="isListening()"
                  [class.text-red-600]="isListening()"
                  [class.dark:text-red-400]="isListening()"
                  [class.animate-pulse]="isListening()">
                  <i class="fas" [class]="isListening() ? 'fa-stop' : 'fa-microphone'"></i>
                </button>
              }

              <button type="submit" [disabled]="isLoading()" class="w-12 h-12 flex items-center justify-center bg-indigo-600 text-white rounded-full hover:bg-indigo-700 disabled:bg-indigo-300 dark:disabled:bg-indigo-800 disabled:cursor-not-allowed transition-colors duration-300 shrink-0">
                  <i class="fas fa-paper-plane"></i>
              </button>
            </form>
          </div>
        </div>
      } @else if (studyMode() === 'flashcards' && flashcards().length > 0) {
        <!-- Flashcards View -->
        <div class="flex-grow flex flex-col bg-white dark:bg-slate-800 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
          <div class="p-4 border-b border-slate-200 dark:border-slate-700 flex justify-between items-center">
            <h3 class="text-lg font-semibold"><i class="fas fa-clone mr-2 text-indigo-500"></i>Flashcards</h3>
            <button (click)="exitFlashcards()" class="text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:underline">Exit</button>
          </div>
          <div class="flex-grow flex flex-col items-center justify-center p-4 gap-4">
            <div class="w-full max-w-2xl h-80 flashcard-container" (click)="flipCard()">
              <div class="flashcard rounded-2xl shadow-lg border border-slate-200 dark:border-slate-700" [class.is-flipped]="isCardFlipped()">
                <div class="flashcard-face flashcard-front bg-slate-100 dark:bg-slate-700 p-6 rounded-2xl">
                  <span class="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase">Question</span>
                  <p class="text-2xl text-center font-semibold mt-2">{{ flashcards()[currentFlashcardIndex()].question }}</p>
                </div>
                <div class="flashcard-face flashcard-back bg-indigo-100 dark:bg-indigo-900/50 p-6 rounded-2xl">
                  <span class="text-xs font-semibold text-indigo-500 dark:text-indigo-400 uppercase">Answer</span>
                  <p class="text-xl text-center font-medium mt-2 text-indigo-900 dark:text-indigo-200">{{ flashcards()[currentFlashcardIndex()].answer }}</p>
                </div>
              </div>
            </div>
            <div class="text-center">
              <p class="text-sm text-slate-500 dark:text-slate-400 mb-2">Click card to flip</p>
              <p class="font-semibold">{{ currentFlashcardIndex() + 1 }} / {{ flashcards().length }}</p>
            </div>
            <div class="flex items-center gap-4">
              <button (click)="prevCard()" class="w-14 h-14 flex items-center justify-center bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-full hover:bg-slate-300 dark:hover:bg-slate-600 transition-colors"><i class="fas fa-arrow-left"></i></button>
              <button (click)="nextCard()" class="w-14 h-14 flex items-center justify-center bg-indigo-600 text-white rounded-full hover:bg-indigo-700 transition-colors"><i class="fas fa-arrow-right"></i></button>
            </div>
          </div>
        </div>
      }
    </div>
  </main>

  <!-- Notes Panel -->
  @if (contextMode() !== 'none') {
    <!-- Backdrop -->
    <div 
      (click)="toggleNotesPanel()"
      class="fixed inset-0 bg-black/30 z-20 transition-opacity"
      [class.opacity-100]="isNotesPanelOpen()"
      [class.opacity-0]="!isNotesPanelOpen()"
      [class.pointer-events-auto]="isNotesPanelOpen()"
      [class.pointer-events-none]="!isNotesPanelOpen()">
    </div>
    <!-- Panel -->
    <aside 
      class="fixed top-0 right-0 h-full w-full max-w-md bg-white dark:bg-slate-800 z-30 shadow-2xl flex flex-col transition-transform duration-300"
      [class.translate-x-0]="isNotesPanelOpen()"
      [class.translate-x-full]="!isNotesPanelOpen()">
        <header class="p-4 border-b border-slate-200 dark:border-slate-700 flex justify-between items-center">
          <h2 class="text-xl font-bold">My Study Notes</h2>
          <button (click)="toggleNotesPanel()" class="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-700">
            <i class="fas fa-times"></i>
          </button>
        </header>

        <!-- Note Creation -->
        <div class="p-4 border-b border-slate-200 dark:border-slate-700">
          @if(linkingNoteToMessage(); as linkedMessage) {
            <div class="mb-2 p-2 bg-indigo-50 dark:bg-indigo-900/50 rounded-md text-sm text-indigo-800 dark:text-indigo-200">
              <p class="font-semibold">Adding note for:</p>
              <blockquote class="border-l-2 border-indigo-300 dark:border-indigo-600 pl-2 italic truncate">
                {{ linkedMessage.text }}
              </blockquote>
            </div>
          }
          <textarea #noteTextarea placeholder="Write your note here..." class="w-full h-24 p-2 bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"></textarea>
          <div class="flex justify-end items-center gap-2 mt-2">
             @if(linkingNoteToMessage()) {
              <button (click)="cancelNote()" class="text-sm font-medium text-slate-600 dark:text-slate-300 hover:underline">Cancel</button>
             }
            <button (click)="saveNote(noteTextarea)" class="px-4 py-2 bg-indigo-600 text-white font-semibold rounded-md hover:bg-indigo-700 transition-colors">Save Note</button>
          </div>
        </div>
        
        <!-- Notes List -->
        <div class="flex-grow p-4 overflow-y-auto space-y-4">
          @if (studyNotes().length === 0) {
            <div class="text-center text-slate-500 dark:text-slate-400 py-10">
              <i class="fas fa-book text-4xl mb-2"></i>
              <p>You haven't saved any notes yet.</p>
            </div>
          } @else {
            @for (note of studyNotes(); track note.id) {
              <div class="bg-slate-50 dark:bg-slate-700/50 p-3 rounded-lg group relative">
                 <button (click)="deleteNote(note.id)" class="absolute top-2 right-2 p-1.5 rounded-full text-slate-400 hover:bg-red-100 hover:text-red-600 dark:hover:bg-red-900/50 opacity-0 group-hover:opacity-100 transition-opacity">
                  <i class="fas fa-trash-alt text-xs"></i>
                </button>
                <p class="text-sm whitespace-pre-wrap">{{ note.text }}</p>
                @if(getLinkedMessage(note.linkedMessageId); as linkedMessage) {
                  <div class="mt-2 pt-2 border-t border-slate-200 dark:border-slate-600">
                     <p class="text-xs text-slate-500 dark:text-slate-400 italic truncate">
                       Linked to: "{{ linkedMessage.text }}"
                     </p>
                  </div>
                }
                <p class="text-right text-xs text-slate-400 dark:text-slate-500 mt-2">{{ formatTimestamp(note.timestamp) }}</p>
              </div>
            }
          }
        </div>
    </aside>
  }
</div>
`,
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [CommonModule],
  providers: [GeminiService],
})
export class AppComponent {
  private geminiService = inject(GeminiService);

  contextMode = signal<'none' | 'file' | 'web'>('none');
  uploadedFile = signal<StoredFile | null>(null);
  chatHistory = signal<ChatMessage[]>([]);
  isLoading = signal<boolean>(false);
  error = signal<string | null>(null);

  // State for study modes
  studyMode = signal<'default' | 'flashcards'>('default');
  flashcards = signal<Flashcard[]>([]);
  currentFlashcardIndex = signal(0);
  isCardFlipped = signal(false);
  
  // State for voice input
  isListening = signal<boolean>(false);
  speechRecognitionSupported = false;
  private recognition: any;

  // State for notes
  isNotesPanelOpen = signal(false);
  studyNotes = signal<StudyNote[]>([]);
  linkingNoteToMessage = signal<ChatMessage | null>(null);

  private readonly storageKey = 'studyBuddyProgress';
  private readonly MAX_STORAGE_BYTES = 4 * 1024 * 1024; // 4MB to be safe

  constructor() {
    this.setupSpeechRecognition();
    this.loadProgress();

    effect(() => {
      this.saveProgress();
    });
  }
  
  private saveProgress(): void {
    const progress = {
      contextMode: this.contextMode(),
      file: this.uploadedFile(),
      history: this.chatHistory(),
      studyMode: this.studyMode(),
      flashcards: this.flashcards(),
      currentFlashcardIndex: this.currentFlashcardIndex(),
      isCardFlipped: this.isCardFlipped(),
      studyNotes: this.studyNotes(),
    };
    
    if (progress.contextMode === 'none') {
      return; // Nothing to save
    }

    try {
      const stringifiedProgress = JSON.stringify(progress);
      if (stringifiedProgress.length > this.MAX_STORAGE_BYTES) {
        console.warn('Study progress is too large to save.');
        return; 
      }
      localStorage.setItem(this.storageKey, stringifiedProgress);
    } catch (e) {
      console.error('Error saving progress to localStorage:', e);
      if (e instanceof DOMException && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED')) {
        localStorage.removeItem(this.storageKey);
      }
    }
  }

  private loadProgress(): void {
    const savedProgress = localStorage.getItem(this.storageKey);
    if (savedProgress) {
      try {
        const progress = JSON.parse(savedProgress);
        if (progress.contextMode) this.contextMode.set(progress.contextMode);
        if (progress.file) this.uploadedFile.set(progress.file);
        if (progress.history) this.chatHistory.set(progress.history);
        if (progress.studyMode) this.studyMode.set(progress.studyMode);
        if (progress.flashcards) this.flashcards.set(progress.flashcards);
        if (progress.currentFlashcardIndex) this.currentFlashcardIndex.set(progress.currentFlashcardIndex);
        if (progress.isCardFlipped) this.isCardFlipped.set(progress.isCardFlipped);
        if (progress.studyNotes) this.studyNotes.set(progress.studyNotes);
      } catch (e) {
        console.error("Failed to load progress from localStorage", e);
        localStorage.removeItem(this.storageKey);
      }
    }
  }

  private setupSpeechRecognition(): void {
    const recognitionClass = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (recognitionClass) {
      this.speechRecognitionSupported = true;
      this.recognition = new recognitionClass();
      this.recognition.continuous = false;
      this.recognition.lang = 'en-US';
      this.recognition.interimResults = false;
      this.recognition.maxAlternatives = 1;

      this.recognition.onstart = () => this.isListening.set(true);
      this.recognition.onend = () => this.isListening.set(false);
      this.recognition.onerror = (event: any) => {
        console.error('Speech recognition error', event.error);
        if (event.error === 'not-allowed') {
          alert('Microphone access was denied. Please allow microphone access in your browser settings to use voice input.');
        }
        this.isListening.set(false);
      };
    } else {
      console.warn('Speech Recognition API not supported in this browser.');
    }
  }

  private addMessage(role: 'user' | 'model', text: string, sources?: GroundingSource[]): void {
    const newMessage: ChatMessage = {
      id: Date.now() + Math.random(),
      role,
      text,
      sources,
    };
    this.chatHistory.update(h => [...h, newMessage]);
  }

  toggleVoiceRecognition(promptInput: HTMLInputElement): void {
    if (!this.speechRecognitionSupported) return;

    if (this.isListening()) {
      this.recognition.stop();
      return;
    }
    
    this.recognition.onresult = (event: any) => {
      promptInput.value = event.results[event.results.length - 1][0].transcript;
    };

    try {
      this.recognition.start();
    } catch(e) {
      console.error("Could not start recognition", e);
      this.isListening.set(false);
    }
  }

  async onFileChange(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;

    this.isLoading.set(true);
    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    const textBasedExtensions = ['docx', 'xlsx', 'xls', 'csv', 'txt'];
    const base64BasedExtensions = ['pdf', 'png', 'jpeg', 'jpg'];
    
    try {
      if (textBasedExtensions.includes(extension)) {
        const text = await this.extractTextFromFile(file);
        this.uploadedFile.set({ name: file.name, content: text, type: 'text', mimeType: 'text/plain' });
      } else if (base64BasedExtensions.includes(extension)) {
        const { base64, mimeType } = await this.fileToBase64(file);
        this.uploadedFile.set({ name: file.name, content: base64, type: 'base64', mimeType: mimeType });
      } else {
        throw new Error(`Unsupported file type: .${extension}`);
      }
      this.contextMode.set('file');
      this.chatHistory.set([]);
      this.addMessage('model', `File "${file.name}" loaded! What would you like to know?`);
    } catch(e) {
       const errorMessage = e instanceof Error ? e.message : 'An unknown error occurred while processing the file.';
       alert(`Error: ${errorMessage}`);
       this.error.set(errorMessage);
    } finally {
       this.isLoading.set(false);
       (event.target as HTMLInputElement).value = '';
    }
  }

  startWebStudy(): void {
    this.contextMode.set('web');
    this.chatHistory.set([]);
    this.addMessage('model', "I'm ready to help you study from the web. What topic are you interested in?");
  }

  private async callGeminiWithFileContext(prompt: string, isForFlashcards = false): Promise<any> {
    const file = this.uploadedFile();
    if (!file) throw new Error("No file uploaded.");

    if (file.type === 'text') {
        if (isForFlashcards) {
            return this.geminiService.generateFlashcardsWithTextContext(file.content);
        }
        return this.geminiService.generateContentWithTextContext(prompt, file.content);
    } else { // 'base64'
         if (isForFlashcards) {
            return this.geminiService.generateFlashcards(file.content, file.mimeType);
        }
        return this.geminiService.generateContentWithFile(prompt, file.content, file.mimeType);
    }
  }

  async askQuestion(promptInput: HTMLInputElement): Promise<void> {
    const prompt = promptInput.value;
    if (!prompt || this.isLoading()) return;
    
    promptInput.value = '';
    this.isLoading.set(true);
    this.error.set(null);
    this.addMessage('user', prompt);

    try {
      if (this.contextMode() === 'file') {
        const responseText = await this.callGeminiWithFileContext(prompt);
        this.addMessage('model', responseText);
      } else if (this.contextMode() === 'web') {
        const response = await this.geminiService.generateContentWithWebSearch(prompt);
        this.addMessage('model', response.text, response.sources);
      }
    } catch (e) {
      const errorMessage = e instanceof Error ? e.message : 'An unknown error occurred.';
      this.error.set(errorMessage);
       this.addMessage('model', `Sorry, I ran into an error: ${errorMessage}`);
    } finally {
      this.isLoading.set(false);
    }
  }

  async generatePracticeTest(): Promise<void> {
    if (!this.uploadedFile() || this.isLoading()) { return; }
    this.isLoading.set(true);
    const userMessage = 'Generate a practice test based on the document.';
    this.addMessage('user', userMessage);
    const modelPrompt = "Generate a short practice test with 3-5 multiple choice questions based on the content of this document. Make sure to provide the answers separately at the end of the test.";
    try {
        const response = await this.callGeminiWithFileContext(modelPrompt);
        this.addMessage('model', response);
    } catch (e) {
        const errorMessage = e instanceof Error ? e.message : 'An unknown error occurred.';
        this.addMessage('model', `Sorry, I ran into an error: ${errorMessage}`);
    } finally {
        this.isLoading.set(false);
    }
  }

  async summarizeDocument(): Promise<void> {
    if (!this.uploadedFile() || this.isLoading()) { return; }
    this.isLoading.set(true);
    const userMessage = 'Summarize this document.';
    this.addMessage('user', userMessage);
    const modelPrompt = 'Provide a concise summary of the key points and main ideas presented in this document.';
    try {
      const response = await this.callGeminiWithFileContext(modelPrompt);
      this.addMessage('model', response);
    } catch (e) {
      const errorMessage = e instanceof Error ? e.message : 'An unknown error occurred.';
      this.addMessage('model', `Sorry, I ran into an error: ${errorMessage}`);
    } finally {
      this.isLoading.set(false);
    }
  }
  
  async startFlashcards(): Promise<void> {
    if (!this.uploadedFile()) return;
    this.isLoading.set(true);
    this.addMessage('user', 'Create flashcards for me.');
    try {
      const response = await this.callGeminiWithFileContext('', true);
      const parsed = JSON.parse(response);
      if (parsed.flashcards && parsed.flashcards.length > 0) {
        this.flashcards.set(parsed.flashcards);
        this.studyMode.set('flashcards');
      } else {
        throw new Error('Could not generate flashcards.');
      }
    } catch (e) {
      const errorMessage = e instanceof Error ? e.message : 'An unknown error occurred.';
      this.addMessage('model', `Sorry, I ran into an error: ${errorMessage}`);
    } finally {
      this.isLoading.set(false);
    }
  }

  exportAsPDF(): void {
    const file = this.uploadedFile();
    const history = this.chatHistory();
    const notes = this.studyNotes();

    if (!file || (history.length === 0 && notes.length === 0)) return;

    const { jsPDF } = jspdf;
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 15;
    const maxWidth = pageWidth - margin * 2;
    let y = 20;

    const addPageIfNeeded = (spaceNeeded: number) => {
        if (y + spaceNeeded > doc.internal.pageSize.getHeight() - margin) {
            doc.addPage();
            y = margin;
        }
    };

    // --- Header ---
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.text('Study Session with StudyBuddy', pageWidth / 2, y, { align: 'center' });
    y += 10;
    
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(12);
    doc.text(`Document: ${file.name}`, margin, y);
    y += 7;
    doc.text(`Date: ${new Date().toLocaleString()}`, margin, y);
    y += 10;
    
    doc.line(margin, y, pageWidth - margin, y);
    y += 10;

    // --- Chat content ---
    if (history.length > 0) {
      history.forEach(message => {
          const prefix = message.role === 'user' ? 'You: ' : 'StudyBuddy: ';
          doc.setFont('helvetica', 'bold');
          const prefixWidth = doc.getTextWidth(prefix);
          const textLines = doc.splitTextToSize(message.text, maxWidth - prefixWidth);
          const blockHeight = textLines.length * 7;
          
          addPageIfNeeded(blockHeight);
          doc.text(prefix, margin, y);
          doc.setFont('helvetica', 'normal');
          doc.text(textLines, margin + prefixWidth, y);
          y += blockHeight;
          
          if (message.sources && message.sources.length > 0) {
              addPageIfNeeded(14);
              doc.setFontSize(10);
              doc.setFont('helvetica', 'bold');
              doc.text('Sources:', margin, y); y += 6;
              doc.setFont('helvetica', 'normal');
              doc.setTextColor(0, 0, 255); // Blue links
              message.sources.forEach(source => {
                  const sourceLines = doc.splitTextToSize(source.title, maxWidth - 10);
                  addPageIfNeeded(sourceLines.length * 6);
                  doc.textWithLink(source.title, margin + 5, y, { url: source.uri });
                  y += sourceLines.length * 5;
              });
              doc.setTextColor(0, 0, 0); // Reset color
              doc.setFontSize(12);
          }
          y += 10;
      });
    }

    // --- Study Notes ---
    if (notes.length > 0) {
        addPageIfNeeded(30);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(16);
        doc.text('Study Notes', pageWidth / 2, y, { align: 'center' });
        y += 15;
        doc.line(margin, y - 5, pageWidth - margin, y - 5);

        notes.forEach(note => {
            const linkedMessage = this.getLinkedMessage(note.linkedMessageId);
            const noteHeight = doc.splitTextToSize(note.text, maxWidth).length * 7;
            const linkedMessageHeight = linkedMessage ? doc.splitTextToSize(`"${linkedMessage.text}"`, maxWidth - 5).length * 5 : 0;
            addPageIfNeeded(noteHeight + linkedMessageHeight + 20);

            doc.setFontSize(10);
            doc.setFont('helvetica', 'italic');
            doc.setTextColor(100, 100, 100);
            doc.text(new Date(note.timestamp).toLocaleString(), margin, y);
            y += 6;

            if (linkedMessage) {
                doc.setFontSize(9);
                doc.setFillColor(241, 245, 249); // slate-100
                const quote = `Linked to ${linkedMessage.role === 'user' ? 'your' : 'StudyBuddy\'s'} message: "${linkedMessage.text}"`;
                const quoteLines = doc.splitTextToSize(quote, maxWidth - 4);
                doc.rect(margin, y, maxWidth, (quoteLines.length * 4) + 4, 'F');
                doc.text(quoteLines, margin + 2, y + 4);
                y += (quoteLines.length * 4) + 8;
            }

            doc.setFontSize(12);
            doc.setFont('helvetica', 'normal');
            doc.setTextColor(0, 0, 0);
            const textLines = doc.splitTextToSize(note.text, maxWidth);
            doc.text(textLines, margin, y);
            y += textLines.length * 7 + 10;
        });
    }

    doc.save(`studybuddy_session_${file.name.replace(/[^a-z0-9.]/gi, '_')}.pdf`);
  }

  exitFlashcards(): void {
    this.studyMode.set('default');
    this.flashcards.set([]);
  }

  flipCard(): void { this.isCardFlipped.update(v => !v); }
  nextCard(): void { this.currentFlashcardIndex.update(i => (i + 1) % this.flashcards().length); this.isCardFlipped.set(false); }
  prevCard(): void { this.currentFlashcardIndex.update(i => (i - 1 + this.flashcards().length) % this.flashcards().length); this.isCardFlipped.set(false); }

  reset(): void {
    this.contextMode.set('none');
    this.uploadedFile.set(null);
    this.chatHistory.set([]);
    this.error.set(null);
    this.isLoading.set(false);
    this.studyMode.set('default');
    this.flashcards.set([]);
    this.currentFlashcardIndex.set(0);
    this.isCardFlipped.set(false);
    this.studyNotes.set([]);
    this.isNotesPanelOpen.set(false);
    this.linkingNoteToMessage.set(null);
    localStorage.removeItem(this.storageKey);
  }

  // --- Notes Methods ---
  toggleNotesPanel(): void {
    this.isNotesPanelOpen.update(v => !v);
    if (!this.isNotesPanelOpen()) {
      this.linkingNoteToMessage.set(null); // Clear any pending link when closing panel
    }
  }

  startNoteForMessage(message: ChatMessage): void {
    this.linkingNoteToMessage.set(message);
    this.isNotesPanelOpen.set(true);
  }
  
  cancelNote(): void {
    this.linkingNoteToMessage.set(null);
  }

  saveNote(noteTextarea: HTMLTextAreaElement): void {
    const text = noteTextarea.value.trim();
    if (!text) return;

    const newNote: StudyNote = {
      id: Date.now(),
      text,
      timestamp: new Date().toISOString(),
      linkedMessageId: this.linkingNoteToMessage()?.id,
    };
    
    this.studyNotes.update(notes => [...notes, newNote]);
    
    // Reset
    noteTextarea.value = '';
    this.linkingNoteToMessage.set(null);
  }

  deleteNote(noteId: number): void {
    this.studyNotes.update(notes => notes.filter(n => n.id !== noteId));
  }

  getLinkedMessage(messageId?: number): ChatMessage | undefined {
    if (!messageId) return undefined;
    return this.chatHistory().find(m => m.id === messageId);
  }

  formatTimestamp(timestamp: string): string {
    return new Date(timestamp).toLocaleString();
  }

  private fileToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => {
        const result = reader.result as string;
        const base64 = result.split(',')[1];
        if (base64) {
          resolve({ base64, mimeType: file.type });
        } else {
          reject(new Error('Could not convert file to base64.'));
        }
      };
      reader.onerror = (error) => reject(error);
    });
  }

  private extractTextFromFile(file: File): Promise<string> {
    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    const reader = new FileReader();

    return new Promise((resolve, reject) => {
        reader.onerror = () => {
            reader.abort();
            reject(new DOMException("Problem parsing input file."));
        };

        reader.onload = async () => {
            try {
                const buffer = reader.result;
                let text = '';
                switch (extension) {
                    case 'txt':
                    case 'csv':
                        text = buffer as string;
                        break;
                    case 'docx':
                        const docxResult = await mammoth.extractRawText({ arrayBuffer: buffer });
                        text = docxResult.value;
                        break;
                    case 'xlsx':
                    case 'xls':
                        const workbook = XLSX.read(buffer, { type: 'array' });
                        let content: string[] = [];
                        workbook.SheetNames.forEach((sheetName: string) => {
                            content.push(`Sheet: ${sheetName}\n`);
                            const worksheet = workbook.Sheets[sheetName];
                            const sheetData = XLSX.utils.sheet_to_csv(worksheet);
                            content.push(sheetData);
                            content.push('\n\n');
                        });
                        text = content.join('');
                        break;
                }
                resolve(text);
            } catch (e) {
                console.error(`Error processing .${extension} file`, e);
                reject(new Error(`Could not read content from ${file.name}. The file might be corrupted or in an unsupported format.`));
            }
        };

        if (extension === 'txt' || extension === 'csv') {
            reader.readAsText(file);
        } else if (extension === 'docx' || extension === 'xlsx' || extension === 'xls') {
            reader.readAsArrayBuffer(file);
        } else {
            reject(new Error("Unsupported file type for text extraction."));
        }
    });
  }
}