import { describe, expect, test } from 'vitest'

import { parseOperator } from '.'

const complete = {
  OPERATOR_ADDRESS: 'Example Street 1 | 12345 Example Town | Germany',
  OPERATOR_EMAIL: 'contact@example.com',
  OPERATOR_NAME: 'Erika Mustermann',
}

describe('the operator details', () => {
  test('are read when all are set, the address line by line', () => {
    expect(parseOperator(complete)).toEqual({
      address: ['Example Street 1', '12345 Example Town', 'Germany'],
      email: 'contact@example.com',
      name: 'Erika Mustermann',
    })
  })

  test('are unknown when none is set, or all are empty', () => {
    expect(parseOperator({ PATH: '/bin' })).toBeNull()
    expect(parseOperator({ OPERATOR_ADDRESS: '', OPERATOR_EMAIL: ' ', OPERATOR_NAME: '' })).toBeNull()
  })

  test.each(Object.keys(complete))('are refused without %s, by name', (name) => {
    expect(() => parseOperator({ ...complete, [name]: undefined })).toThrow(new RegExp(`missing: ${name}\\.`))
    expect(() => parseOperator({ ...complete, [name]: ' ' })).toThrow(new RegExp(`missing: ${name}\\.`))
  })

  test.each([
    ['OPERATOR_EMAIL', ['contact', 'a@example.com, b@example.com', 'Erika <contact@example.com>']],
    ['OPERATOR_ADDRESS', ['|', 'Example Street 1 || Germany', 'Example Street 1 |']],
  ])('are refused with a %s that can not be right', (name, values) => {
    for (const value of values) {
      expect(() => parseOperator({ ...complete, [name]: value }), value).toThrow(new RegExp(`^${name} is not valid`))
    }
  })
})
