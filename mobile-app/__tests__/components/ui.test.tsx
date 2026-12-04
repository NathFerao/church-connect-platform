import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import ScreenHeader from '../../src/components/ScreenHeader';
import SectionHeader from '../../src/components/SectionHeader';
import ListRow from '../../src/components/ListRow';
import EmptyState from '../../src/components/EmptyState';
import Avatar from '../../src/components/Avatar';
import FeedPost from '../../src/components/FeedPost';
import { renderWithProviders, resetStores } from '../helpers/render';

beforeEach(() => resetStores());

describe('ScreenHeader', () => {
  it('renders the title as a header with an optional subtitle and right slot', () => {
    renderWithProviders(
      <ScreenHeader title="Prayer Requests" subtitle="Grace Chapel" right={<></>} />
    );
    expect(screen.getByRole('header', { name: 'Prayer Requests' })).toBeTruthy();
    expect(screen.getByText('Grace Chapel')).toBeTruthy();
  });
});

describe('SectionHeader', () => {
  it('renders the section title and calls onActionPress from its action link', () => {
    const onActionPress = jest.fn();
    renderWithProviders(
      <SectionHeader title="Latest" actionLabel="See all" onActionPress={onActionPress} />
    );
    expect(screen.getByText('Latest')).toBeTruthy();
    fireEvent.press(screen.getByText('See all'));
    expect(onActionPress).toHaveBeenCalledTimes(1);
  });

  it('renders without an action when none is given', () => {
    renderWithProviders(<SectionHeader title="Latest" />);
    expect(screen.getByText('Latest')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('ListRow', () => {
  it('shows title and subtitle and calls onPress when tapped', () => {
    const onPress = jest.fn();
    renderWithProviders(<ListRow title="Sunday Service" subtitle="Sun, 9:00" onPress={onPress} />);
    expect(screen.getByText('Sunday Service')).toBeTruthy();
    expect(screen.getByText('Sun, 9:00')).toBeTruthy();
    fireEvent.press(screen.getByText('Sunday Service'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('is not tappable without onPress', () => {
    renderWithProviders(<ListRow title="Read only" />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Read only')).toBeTruthy();
  });
});

describe('EmptyState', () => {
  it('shows the message and optional hint', () => {
    renderWithProviders(<EmptyState message="No prayer requests yet" hint="Share the first one" />);
    expect(screen.getByText('No prayer requests yet')).toBeTruthy();
    expect(screen.getByText('Share the first one')).toBeTruthy();
  });
});

describe('Avatar', () => {
  it('falls back to initials when there is no image', () => {
    renderWithProviders(<Avatar name="Jane Doe" />);
    expect(screen.getByText('JD')).toBeTruthy();
  });

  it('renders the image when imageUrl is given', () => {
    renderWithProviders(<Avatar name="Jane Doe" imageUrl="https://example.com/a.png" />);
    expect(screen.getByTestId('avatar-image')).toBeTruthy();
    expect(screen.queryByText('JD')).toBeNull();
  });
});

describe('FeedPost', () => {
  it('shows author, meta, body and the footer slot', () => {
    renderWithProviders(
      <FeedPost
        authorName="Jane Doe"
        meta="Dec 3 · Pastor"
        body="Bring a dish on Sunday."
        footer={<></>}
      />
    );
    expect(screen.getByText('Jane Doe')).toBeTruthy();
    expect(screen.getByText('Dec 3 · Pastor')).toBeTruthy();
    expect(screen.getByText('Bring a dish on Sunday.')).toBeTruthy();
    expect(screen.getByText('JD')).toBeTruthy();
  });

  it('calls onPress when the post body is tapped', () => {
    const onPress = jest.fn();
    renderWithProviders(<FeedPost authorName="Jane Doe" body="Picnic" onPress={onPress} />);
    fireEvent.press(screen.getByText('Picnic'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
