'use client';

import { useRef, useState } from 'react';
import type { CustomQuestion } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Plus, Trash2, HelpCircle, Sparkles, Check } from 'lucide-react';

interface CustomQuestionsBuilderProps {
  initialQuestions?: CustomQuestion[];
}

const PRESETS: { label: string; question: CustomQuestion }[] = [
  {
    label: '+ T-Shirt Size',
    question: {
      id: 'q_tshirt',
      label: 'T-Shirt Size',
      type: 'select',
      options: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
      required: true,
    },
  },
  {
    label: '+ Dietary Preference',
    question: {
      id: 'q_diet',
      label: 'Dietary Preferences',
      type: 'select',
      options: ['Vegetarian', 'Vegan', 'Halal', 'No Restrictions'],
      required: false,
    },
  },
  {
    label: '+ GitHub / Portfolio',
    question: {
      id: 'q_github',
      label: 'GitHub or Portfolio Link',
      type: 'text',
      required: false,
    },
  },
  {
    label: '+ Student Roll / USN',
    question: {
      id: 'q_roll_no',
      label: 'University USN / Roll Number',
      type: 'text',
      required: true,
    },
  },
];

export function CustomQuestionsBuilder({ initialQuestions = [] }: CustomQuestionsBuilderProps) {
  const [questions, setQuestions] = useState<CustomQuestion[]>(initialQuestions);
  const [newLabel, setNewLabel] = useState('');
  const [newType, setNewType] = useState<'text' | 'select' | 'textarea' | 'checkbox'>('text');
  const [newOptions, setNewOptions] = useState('');
  const [newRequired, setNewRequired] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const presetCounterRef = useRef(0);

  const handleAddQuestion = () => {
    if (!newLabel.trim()) return;

    const id = `q_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const parsedOptions =
      newType === 'select'
        ? newOptions
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;

    const question: CustomQuestion = {
      id,
      label: newLabel.trim(),
      type: newType,
      options: parsedOptions && parsedOptions.length > 0 ? parsedOptions : ['Option 1', 'Option 2'],
      required: newRequired,
    };

    setQuestions([...questions, question]);
    setNewLabel('');
    setNewOptions('');
    setNewRequired(false);
    setIsAdding(false);
  };

  const handleApplyPreset = (preset: CustomQuestion) => {
    presetCounterRef.current += 1;
    const uniqueId = `${preset.id}_${presetCounterRef.current}`;
    setQuestions([...questions, { ...preset, id: uniqueId }]);
  };

  const handleRemoveQuestion = (id: string) => {
    setQuestions(questions.filter((q) => q.id !== id));
  };

  return (
    <div className="space-y-4 pt-2">
      <input type="hidden" name="custom_questions" value={JSON.stringify(questions)} />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E5E4DF] pb-3">
        <div>
          <label className="text-xs font-semibold uppercase tracking-wider text-[#191B20] flex items-center gap-1.5">
            Custom Registration Questions
            <span className="text-[10px] font-normal text-[#686C75] lowercase">(e.g. t-shirt size, diet, portfolio)</span>
          </label>
          <p className="text-[11px] text-[#686C75] mt-0.5">
            Gather participant details automatically when students register.
          </p>
        </div>

        <Button
          type="button"
          onClick={() => setIsAdding(!isAdding)}
          variant="outline"
          size="sm"
          className="text-xs"
        >
          <Plus className="w-3.5 h-3.5 mr-1" /> Add Custom Question
        </Button>
      </div>

      {/* Preset Quick Chips */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold text-[#686C75] flex items-center gap-1">
          <Sparkles className="w-3 h-3 text-[#3457D5]" /> Quick Presets:
        </span>
        {PRESETS.map((p, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => handleApplyPreset(p.question)}
            className="text-[11px] px-2.5 py-1 rounded bg-[#F7F6F2] hover:bg-[#E9EDFF] hover:text-[#3457D5] border border-[#E5E4DF] text-[#191B20] transition-colors"
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Adding Box */}
      {isAdding && (
        <div className="p-4 bg-[#F7F6F2] border border-[#E5E4DF] rounded-[6px] space-y-3 text-xs">
          <p className="font-semibold text-[#191B20]">New Question Details</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase text-[#686C75] mb-1">
                Question Label
              </label>
              <input
                type="text"
                placeholder="e.g. T-Shirt Size, GitHub Profile URL"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                className="w-full h-9 px-3 rounded-[4px] border border-[#E5E4DF] bg-white text-xs text-[#191B20] focus:ring-1 focus:ring-[#3457D5] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase text-[#686C75] mb-1">
                Field Type
              </label>
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value as any)}
                className="w-full h-9 px-3 rounded-[4px] border border-[#E5E4DF] bg-white text-xs text-[#191B20] focus:ring-1 focus:ring-[#3457D5] focus:outline-none"
              >
                <option value="text">Single-line Text Input</option>
                <option value="select">Dropdown Selection (Select)</option>
                <option value="textarea">Multi-line Textarea</option>
                <option value="checkbox">Checkbox Confirmation</option>
              </select>
            </div>
          </div>

          {newType === 'select' && (
            <div>
              <label className="block text-[11px] font-semibold uppercase text-[#686C75] mb-1">
                Dropdown Options (Comma-separated)
              </label>
              <input
                type="text"
                placeholder="e.g. Small, Medium, Large, Extra Large"
                value={newOptions}
                onChange={(e) => setNewOptions(e.target.value)}
                className="w-full h-9 px-3 rounded-[4px] border border-[#E5E4DF] bg-white text-xs text-[#191B20] focus:ring-1 focus:ring-[#3457D5] focus:outline-none"
              />
            </div>
          )}

          <div className="flex items-center justify-between pt-1">
            <label className="flex items-center gap-2 cursor-pointer text-xs text-[#191B20]">
              <input
                type="checkbox"
                checked={newRequired}
                onChange={(e) => setNewRequired(e.target.checked)}
                className="rounded border-[#E5E4DF] text-[#3457D5] focus:ring-[#3457D5]"
              />
              <span>Mark as required response</span>
            </label>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                onClick={() => setIsAdding(false)}
                variant="outline"
                size="sm"
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleAddQuestion}
                variant="primary"
                size="sm"
                disabled={!newLabel.trim()}
              >
                Add Question
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Questions List */}
      {questions.length > 0 ? (
        <div className="space-y-2">
          {questions.map((q, idx) => (
            <div
              key={q.id}
              className="p-3 bg-white border border-[#E5E4DF] rounded-[6px] flex items-center justify-between gap-3 text-xs shadow-xs"
            >
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[#191B20]">
                    {idx + 1}. {q.label}
                  </span>
                  {q.required && (
                    <span className="text-[10px] uppercase font-bold text-[#B43C3C] bg-[#FDF0F0] px-1.5 py-0.2 rounded">
                      Required
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[#686C75]">
                  Type: <span className="font-mono text-[#191B20]">{q.type}</span>
                  {q.options && q.options.length > 0 && (
                    <> • Options: {q.options.join(', ')}</>
                  )}
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleRemoveQuestion(q.id)}
                className="text-[#686C75] hover:text-[#B43C3C] p-1 transition-colors"
                title="Remove question"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="p-4 border border-dashed border-[#E5E4DF] rounded-[6px] text-center text-xs text-[#686C75]">
          No custom questions added. Click above to add questions or pick a quick preset.
        </div>
      )}
    </div>
  );
}
