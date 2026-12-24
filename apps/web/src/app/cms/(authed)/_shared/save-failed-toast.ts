import { toast } from 'sonner'

/**
 * Failed save: stays long enough to read and repeats replace each other (stable id per item).
 * The caller dismisses the same id when that item saves.
 */
export function saveFailedToast(id: string, message: string, options?: { description?: string }) {
  toast.error(message, { ...options, id, duration: 10_000, closeButton: true })
}
