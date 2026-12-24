import assert from 'node:assert/strict';
import test from 'node:test';
import { getClientFormFromClient, getClientPayload } from './client-form.ts';

test('loads existing client values into the edit form', () => {
  const form = getClientFormFromClient({
    id: 1,
    firstName: 'Ana',
    lastName: 'Diaz',
    birthDate: '1990-04-03T00:00:00.000Z',
    dependents: 2,
    phone: '(809) 555-1111',
    createdById: 'u1',
    active: true,
    createdAt: '',
    updatedAt: '',
    loans: [],
  });

  assert.equal(form.firstName, 'Ana');
  assert.equal(form.birthDate, '1990-04-03');
  assert.equal(form.dependents, '2');
  assert.equal(form.phone, '(809) 555-1111');
});

test('builds a clean client payload from form values', () => {
  const payload = getClientPayload({
    firstName: ' Ana ',
    lastName: ' Diaz ',
    identification: '',
    birthDate: '',
    gender: '',
    maritalStatus: '',
    nationality: '',
    dependents: '',
    phone: ' 809 ',
    altPhone: '',
    email: '',
    address: '',
    notes: '',
    photo: '',
  });

  assert.deepEqual(payload, {
    firstName: 'Ana',
    lastName: 'Diaz',
    identification: undefined,
    phone: '809',
    altPhone: undefined,
    email: undefined,
    address: undefined,
    birthDate: undefined,
    gender: undefined,
    maritalStatus: undefined,
    nationality: undefined,
    dependents: undefined,
    photo: undefined,
    notes: undefined,
  });
});

test('includes an empty photo when editing so an existing profile photo can be removed', () => {
  const payload = getClientPayload(
    {
      firstName: 'Ana',
      lastName: 'Diaz',
      identification: '',
      birthDate: '',
      gender: '',
      maritalStatus: '',
      nationality: '',
      dependents: '',
      phone: '',
      altPhone: '',
      email: '',
      address: '',
      notes: '',
      photo: '',
    },
    true,
  );

  assert.equal(payload.photo, '');
});

test('preserves expanded profile fields when editing a client', () => {
  const form = getClientFormFromClient({
    id: 5,
    firstName: 'Ana',
    lastName: 'Díaz',
    city: 'Santiago',
    incomeType: 'Empleado',
    monthlyIncome: 25000,
    guarantorName: 'Luis Díaz',
    tags: ['Referido'],
    createdById: 'u1',
    active: true,
    createdAt: '',
    updatedAt: '',
    loans: [],
  });

  assert.equal(form.monthlyIncome, '25000');
  assert.deepEqual(getClientPayload(form).tags, ['Referido']);
  assert.equal(getClientPayload(form).guarantorName, 'Luis Díaz');
});

test('handles creditLimit, blacklisted, and blacklistReason on create and edit payloads', () => {
  const form = getClientFormFromClient({
    id: 9,
    firstName: 'Carlos',
    lastName: 'Marte',
    creditLimit: 125000,
    blacklisted: true,
    blacklistReason: 'Mora histórica en otra cartera',
    createdById: 'u1',
    active: true,
    createdAt: '',
    updatedAt: '',
    loans: [],
  });

  assert.equal(form.creditLimit, '125000');
  assert.equal(form.blacklisted, true);
  assert.equal(form.blacklistReason, 'Mora histórica en otra cartera');

  const createPayload = getClientPayload(form);
  assert.equal(createPayload.creditLimit, 125000);
  assert.equal(createPayload.blacklisted, true);
  assert.equal(createPayload.blacklistReason, 'Mora histórica en otra cartera');

  const clearedEditPayload = getClientPayload(
    {
      ...form,
      creditLimit: '',
      blacklisted: false,
      blacklistReason: 'Texto que debe limpiarse al desbloquear',
    },
    true,
  );
  assert.equal(clearedEditPayload.creditLimit, null);
  assert.equal(clearedEditPayload.blacklisted, false);
  assert.equal(clearedEditPayload.blacklistReason, null);
});
