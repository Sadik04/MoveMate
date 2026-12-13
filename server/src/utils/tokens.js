const jwt = require('jsonwebtoken');
const config = require('../config');

function signToken(user) {
  return jwt.sign({ role: user.role }, config.jwtSecret, {
    subject: user.id,
    expiresIn: config.jwtExpiresIn,
  });
}

function verifyToken(token) {
  return jwt.verify(token, config.jwtSecret);
}

/**
 * Short-lived link token for downloading one invoice PDF (Sprint 6), e.g. when the phone
 * opens the PDF in its browser, which cannot send the login header. Valid 5 minutes,
 * only for that booking, and never accepted as a login token.
 */
function signDownloadToken(userId, bookingId) {
  return jwt.sign({ bid: bookingId, purpose: 'invoice' }, config.jwtSecret, {
    subject: userId, expiresIn: '5m', audience: 'movemate-invoice',
  });
}

function verifyDownloadToken(token) {
  return jwt.verify(token, config.jwtSecret, { audience: 'movemate-invoice' });
}

module.exports = { signToken, verifyToken, signDownloadToken, verifyDownloadToken };
