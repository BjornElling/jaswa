import type { ComponentProps } from 'react';

const typingAidsOff = { autoCorrect: 'off', spellCheck: false } as const;
type SuggestionProp = 'autoComplete' | keyof typeof typingAidsOff;

const nonTypingInputTypes = new Set(['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit']);

export function Input({ type, ...props }: Omit<ComponentProps<'input'>, SuggestionProp | 'list'>) {
  // Keep the policy after the caller's props, including props passed by spread.
  return <input {...props} type={type} {...typingAidsOff}
    autoComplete={nonTypingInputTypes.has(type ?? '') ? undefined : 'off'} list={undefined} />;
}

export function Textarea(props: Omit<ComponentProps<'textarea'>, SuggestionProp>) {
  return <textarea {...props} {...typingAidsOff} autoComplete="off" />;
}
