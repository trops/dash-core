// bot-avatars draws on a canvas, which jsdom hasn't got.
const React = require("react");

module.exports = {
  BotAvatar: ({ type }) => React.createElement("span", { "data-type": type }),
};
