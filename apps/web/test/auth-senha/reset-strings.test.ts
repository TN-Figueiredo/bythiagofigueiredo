import { describe, it, expect } from 'vitest'
import { RESET_STRINGS } from '../../src/app/_auth/strings'

describe('texto da senha recusada', () => {
  it('diz o que a senha precisa ter', () => {
    expect(RESET_STRINGS.errorPasswordWeak).toBe('Escolha uma senha mais longa, com letras e números.')
  })
})
