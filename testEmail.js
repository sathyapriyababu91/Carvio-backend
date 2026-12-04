
require('dotenv').config();

const nodemailer = require('nodemailer');

async function testEmail() {
  const email = process.env.EMAIL_USER?.trim();
  const password = process.env.EMAIL_PASS?.replace(/\s/g, '');

  console.log('EMAIL USER:', email);
  console.log('PASSWORD EXISTS:', Boolean(password));
  console.log('PASSWORD LENGTH:', password?.length);

  if (!email || !password) {
    console.log('ERROR: Email credentials missing.');
    return;
  }

  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: {
      user: email,
      pass: password,
    },
  });

  try {
    await transporter.verify();
    console.log('SUCCESS: Gmail SMTP authentication working!');
  } catch (error) {
    console.log('GMAIL ERROR CODE:', error.code);
    console.log('GMAIL ERROR:', error.message);
  }
}

testEmail();
