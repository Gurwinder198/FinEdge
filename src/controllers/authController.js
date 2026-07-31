import asyncHandler from '../utils/asyncHandler.js';
import { sendData } from '../utils/respond.js';
import * as userService from '../services/userService.js';

export const register = asyncHandler(async (req, res) => {
  const result = await userService.registerUser(req.validated.body);
  sendData(res, result, 201);
});

export const login = asyncHandler(async (req, res) => {
  const result = await userService.loginUser(req.validated.body);
  sendData(res, result);
});
