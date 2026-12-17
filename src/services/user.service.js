const bcrypt = require('bcryptjs');
const { User, RefreshToken } = require('../models');
const { AppError, notFound } = require('../utils/errors');

const paginate = async (model, filter, { page, limit }, sort) => {
  const [data, total] = await Promise.all([
    model.find(filter).sort(sort).skip((page - 1) * limit).limit(limit), model.countDocuments(filter)]);
  return { data, meta: { page, limit, total, pages: Math.ceil(total / limit) } };
};

exports.paginate = paginate;
exports.list = (q) => paginate(User, {}, q, { createdAt: 1 });
exports.create = async ({ password, ...rest }) => User.create({ ...rest, passwordHash: await bcrypt.hash(password, 10) });
exports.get = async (id) => (await User.findById(id)) || Promise.reject(notFound('User'));
exports.update = async (id, { password, ...rest }) => {
  const user = await exports.get(id);
  Object.assign(user, rest);
  if (password) user.passwordHash = await bcrypt.hash(password, 10);
  await user.save();
  if (rest.active === false || password) await RefreshToken.updateMany({ userId: id }, { revoked: true });
  return user;
};
exports.remove = async (auth, id) => {
  if (id === auth.userId) throw new AppError(409, 'CONFLICT', 'You cannot delete yourself');
  await exports.get(id);
  await User.deleteOne({ _id: id });
  await RefreshToken.updateMany({ userId: id }, { revoked: true });
};
