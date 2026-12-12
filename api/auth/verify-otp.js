const {
  normalizeMobile,
  loadAuthorizedUsersFromDatasheet,
  isUserActive,
  verifyOtpChallengeToken,
  createSessionToken,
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
  const otp = String(body.otp || '').replace(/\D/g, '');
  const otpToken = String(body.otpToken || '');

  if (mobile.length < 10 || otp.length !== 6) {
    return sendJson(res, 400, { error: 'Enter your 10-digit mobile number and 6-digit OTP.' });
  }

  const users = loadAuthorizedUsersFromDatasheet();
  const user = users[mobile];
  if (!user || !isUserActive(user)) {
    return sendJson(res, 403, { error: 'Mobile number is not authorized in the datasheet.' });
  }

  const check = verifyOtpChallengeToken(otpToken, mobile, otp);
  if (!check.ok) {
    return sendJson(res, 401, { error: check.error });
  }

  const token = createSessionToken(user);
  return sendJson(res, 200, {
    token,
    user: {
      mobile: user.mobile,
      username: user.mobile,
      fullName: user.fullName,
      designation: user.designation,
      division: user.division || '',
      range: user.range || '',
      round: user.round || '',
      beat: user.beat || ''
    }
  });
};
