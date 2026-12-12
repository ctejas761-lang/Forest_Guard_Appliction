const {
  loadAuthorizedUsersFromDatasheet,
  isUserActive,
  verifySignedPayload,
  sendJson
} = require('../_auth_lib');

module.exports = async (req, res) => {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const payload = verifySignedPayload(token);

  if (!payload || payload.kind !== 'session') {
    return sendJson(res, 401, { error: 'Unauthorized' });
  }

  const users = loadAuthorizedUsersFromDatasheet();
  const user = users[payload.mobile || payload.sub];
  if (!user || !isUserActive(user)) {
    return sendJson(res, 401, { error: 'Mobile number permission revoked in datasheet.' });
  }

  return sendJson(res, 200, {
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
