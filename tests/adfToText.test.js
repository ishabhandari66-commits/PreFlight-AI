import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adfToText } from '../src/adfToText.js';

test('converts a plain paragraph', () => {
  const input = {
    type: 'paragraph',
    content: [{ type: 'text', text: 'Payment failed' }]
  };
assert.equal(adfToText(input), 'Payment failed\n');
});
test('converts a heading', () => {
  const input = {
    type: 'heading',
    content: [{ type: 'text', text: 'Payment Issue' }]
  };

  assert.equal(adfToText(input), 'Payment Issue\n');
});

test('converts a bullet list', () => {
  const input = {
    type: 'bulletList',
    content: [
      {
        type: 'listItem',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Payment failed' }]
          }
        ]
      },
      {
        type: 'listItem',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Transaction pending' }]
          }
        ]
      }
    ]
  };

  assert.equal(
    adfToText(input),
    '• Payment failed\n• Transaction pending\n'
  );
});

test('converts a numbered list', () => {
  const input = {
    type: 'orderedList',
    content: [
      {
        type: 'listItem',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Open the application' }]
          }
        ]
      },
      {
        type: 'listItem',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Make a payment' }]
          }
        ]
      }
    ]
  };

  assert.equal(
    adfToText(input),
    '1. Open the application\n2. Make a payment\n'
  );
});
test('converts a code block', () => {
  const input = {
    type: 'codeBlock',
    content: [{ type: 'text', text: 'console.log("Payment failed");' }]
  };

  assert.equal(
    adfToText(input),
    'console.log("Payment failed");\n'
  );
});

test('converts a blockquote', () => {
  const input = {
    type: 'blockquote',
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Payment is not working.' }]
      }
    ]
  };

  assert.equal(
    adfToText(input),
    '> Payment is not working.\n'
  );
});

test('handles an empty description', () => {
  assert.equal(adfToText(null), '');
});