const sendFeedbackEmail = async ({
  name,
  phone,
  category,
  message,
}) => {
  const email = process.env.EMAIL_USER?.trim();
  const apiKey = process.env.BREVO_API_KEY?.trim();

  if (!email || !apiKey) {
    throw new Error('CARVIO email credentials are missing.');
  }

  // Sent over HTTPS, so Render's SMTP port block does not apply.
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      sender: { name: 'CARVIO Support', email },
      to: [{ email }],
      subject: `CARVIO Support Feedback: ${category}`,
      textContent: [
        'New feedback received from CARVIO.',
        '',
        `Name: ${name}`,
        `Mobile: ${phone}`,
        `Category: ${category}`,
        '',
        'Message:',
        message,
      ].join('\n'),
    }),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || 'Unable to send email.');
  }

  return data;
};

module.exports = { sendFeedbackEmail };