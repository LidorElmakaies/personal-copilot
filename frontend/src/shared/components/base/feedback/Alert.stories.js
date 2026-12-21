import Alert from './Alert';

export default {
  component: Alert,
  parameters: { language: 'en' },
  args: { children: "Couldn't reach the server — you can still add." },
};

export const ErrorVariant = { name: 'Error' };
export const Warning = {
  args: { variant: 'warning', children: '2 entries waiting for the server' },
};
export const Success = {
  args: { variant: 'success', children: 'October is closed' },
};
export const Hebrew = {
  parameters: { language: 'he' },
  args: { children: 'לא ניתן להתחבר לשרת — אפשר עדיין להוסיף' },
};
export const WithTitle = {
  args: {
    title: 'Something went wrong',
    children: 'The statement couldn’t be read.',
  },
};
