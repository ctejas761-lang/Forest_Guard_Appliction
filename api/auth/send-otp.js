const crypto = require('crypto');
const {
  OTP_TTL_SECONDS,
  normalizeMobile,
  loadAuthorizedUsersFromDatasheet,
  isUserActive,
  createOtpChallengeToken,
  deliverOtpSms,
  sendJson,
  readJsonBody
} = require('../_auth_lib');

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const body = await readJsonBody(req);
  if (!body) {
    return sendJson(res, 400, { error: 'Invalid JSON body.' });
  }

  const mobile = normalizeMobile(body.mobile || '');
  if (mobile.length < 10) {
    return sendJson(res, 400, { error: 'Enter a valid 10-digit mobile number.' });
  }

  const users = loadAuthorizedUsersFromDatasheet();
  const totalLoaded = Object.keys(users).length;
  if (totalLoaded === 0) {
    return sendJson(res, 500, {
      error: 'No mobile numbers were found in User login datasheet. Check that your .csv/.xlsx file is inside "User login datasheet/" with a Mobile column.'
    });
  }

  const user = users[mobile];
  if (!user) {
    return sendJson(res, 403, {
      error: 'This mobile number is not in the authorized User Login Datasheet. Only permitted mobile numbers can login.'
    });
  }

  if (!isUserActive(user)) {
    return sendJson(res, 403, {
      error: 'Access for this mobile number is currently inactive. Contact administrator.'
    });
  }

  const otp = String(crypto.randomInt(100000, 1000000));
  const otpToken = createOtpChallengeToken(mobile, otp);

  try {
    const delivery = await deliverOtpSms(mobile, otp, user);
    const payload = {
      ok: true,
      mobile,
      maskedMobile: '*'.repeat(Math.max(0, mobile.length - 4)) + mobile.slice(-4),
      fullName: user.fullName,
      expiresInSeconds: OTP_TTL_SECONDS,
      otpToken,
      deliveryMode: delivery.deliveryMode
    };
    if (delivery.demoOtp) payload.demoOtp = delivery.demoOtp;
    return sendJson(res, 200, payload);
  } catch (err) {
    return sendJson(res, 502, { error: 'Failed to send OTP SMS: ' + (err.message || err) });
  }
};
