import asyncHandler from '../utils/asyncHandler.js';
import { sendData } from '../utils/respond.js';
import * as userService from '../services/userService.js';

export const getMe = asyncHandler(async (req, res) => {
  sendData(res, await userService.getUserById(req.user.id));
});

export const updateMe = asyncHandler(async (req, res) => {
  sendData(res, await userService.updateUser(req.user.id, req.validated.body));
});

export const deleteMe = asyncHandler(async (req, res) => {
  await userService.deleteUser(req.user.id);
  res.status(204).end();
});
