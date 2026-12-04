
const nodemailer = require('nodemailer');

const sendFeedbackEmail = async ({
  name,
  phone,
  category,
  message,
}) => {
  const email = process.env.EMAIL_USER?.trim();
  const appPassword = process.env.EMAIL_PASS?.replace(/\s/g, '');

  if (!email || !appPassword) {
    throw new Error('CARVIO email credentials are missing.');
  }

  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: {
      user: email,
      pass: appPassword,
    },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
  });

  await transporter.verify();

  const result = await transporter.sendMail({
    from: `"CARVIO Support" <${email}>`,
    to: email,
    replyTo: email,
    subject: `CARVIO Support Feedback: ${category}`,
    text: `
New feedback received from CARVIO.

Name: ${name}
Mobile: ${phone}
Category: ${category}

Message:
${message}
`,
  });

  console.log('FEEDBACK EMAIL SENT:', result.messageId);

  return result;
};

module.exports = { sendFeedbackEmail };
