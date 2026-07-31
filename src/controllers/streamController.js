import asyncHandler from '../utils/asyncHandler.js';
import { sendData } from '../utils/respond.js';
import { issueTicket } from '../services/streamTicketService.js';

export const createTicket = asyncHandler(async (req, res) => {
  const result = issueTicket(req.user.id);
  sendData(res, result, 201);
});
