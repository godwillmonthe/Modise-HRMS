import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,it,expect} from 'vitest';
import {Avatar,BalanceAmount,Status,businessDate,offsetDate} from '../src/renderer/ui/desktop';

describe('desktop presentation',()=>{
 it('displays two decimal days and retains the precise input for reconciliation',()=>{
  const html=renderToStaticMarkup(<BalanceAmount units={5967742}/>);
  expect(html).toContain('>5.97<');expect(html).toContain('5.967742 days exactly');
  expect(renderToStaticMarkup(<BalanceAmount units={1}/>)).toContain('0.000001 days exactly');
 });
 it('identifies states by text and limits initials to first and last name',()=>{
  expect(renderToStaticMarkup(<Status value="Pending"/>)).toContain('Pending');
  expect(renderToStaticMarkup(<Avatar name="Fictional Middle Example"/>)).toContain('>FE<');
 });
 it('uses ISO business dates and handles month boundaries in dashboard ranges',()=>{
  expect(businessDate('Africa/Gaborone')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(offsetDate('2024-02-28',2)).toBe('2024-03-01');
 });
});
