import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@cullinos/ui';
import { PageHeader, SectionCard } from '@/components/ui';
import { inputClass, LabeledInput, MutationError } from '@/components/common';
import { marketingApi } from '@/lib/marketing-api';

type HeroSlide = Record<string, unknown>;

function SlideFields({ slide, readOnly }: { slide: HeroSlide; readOnly?: boolean }) {
  return (
    <>
      <LabeledInput label="Headline">
        <input name="headline" defaultValue={String(slide.headline ?? '')} readOnly={readOnly} className={inputClass} />
      </LabeledInput>
      <LabeledInput label="Accent line">
        <input name="headlineAccent" defaultValue={String(slide.headlineAccent ?? '')} readOnly={readOnly} className={inputClass} />
      </LabeledInput>
      <LabeledInput label="Subline">
        <textarea name="subline" defaultValue={String(slide.subline ?? '')} readOnly={readOnly} rows={2} className={inputClass} />
      </LabeledInput>
      <LabeledInput label="Image slot key" hint="e.g. heroRestaurant">
        <input name="imageKey" defaultValue={String(slide.imageKey ?? '')} readOnly={readOnly} className={`${inputClass} font-mono`} />
      </LabeledInput>
    </>
  );
}

const BLANK_SLIDE = { headline: '', headlineAccent: '', subline: '', imageKey: '' };

export function HeroEditorPage() {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<typeof BLANK_SLIDE | null>(null);
  const [headlineError, setHeadlineError] = useState<string | null>(null);
  const drafts = useQuery({
    queryKey: ['marketing', 'hero', 'draft'],
    queryFn: () => marketingApi.listHeroSlides('draft'),
  });
  const published = useQuery({
    queryKey: ['marketing', 'hero', 'published'],
    queryFn: () => marketingApi.listHeroSlides('published'),
    enabled: drafts.isSuccess && drafts.data.length === 0,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['marketing', 'hero'] });
  };

  const updateMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) => marketingApi.updateHeroSlide(id, body),
    onSuccess: invalidate,
  });
  const createMutation = useMutation({
    mutationFn: (slide: typeof BLANK_SLIDE) => {
      const headline = slide.headline.trim();
      if (!headline) throw new Error('Enter a headline');
      const next = (drafts.data?.length ?? 0) + 1;
      return marketingApi.createHeroSlide({
        headline,
        headlineAccent: slide.headlineAccent.trim(),
        subline: slide.subline.trim(),
        imageKey: slide.imageKey.trim() || undefined,
        sortOrder: next - 1,
      });
    },
    onSuccess: () => {
      setDraft(null);
      setHeadlineError(null);
      invalidate();
    },
  });
  const cloneMutation = useMutation({
    mutationFn: () => marketingApi.clonePublishedHero(),
    onSuccess: invalidate,
  });

  const draftSlides = drafts.data ?? [];
  const liveSlides = published.data ?? [];
  const showingLive = drafts.isSuccess && draftSlides.length === 0 && liveSlides.length > 0;
  const empty = drafts.isSuccess && draftSlides.length === 0 && published.isSuccess && liveSlides.length === 0;
  const busyError = updateMutation.error ?? createMutation.error ?? cloneMutation.error;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hero carousel"
        description="Edit home page hero slides (draft). Publish from Marketing overview to go live."
        actions={
          <Button type="button" size="sm" disabled={draft !== null} onClick={() => setDraft(BLANK_SLIDE)}>
            Add slide
          </Button>
        }
      />
      {draft ? (
        <SectionCard title="New slide">
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!draft.headline.trim()) {
                setHeadlineError('Enter a headline');
                return;
              }
              setHeadlineError(null);
              createMutation.mutate(draft);
            }}
          >
            <LabeledInput label="Headline">
              <input
                value={draft.headline}
                onChange={(e) => {
                  setDraft({ ...draft, headline: e.target.value });
                  setHeadlineError(null);
                }}
                className={inputClass}
              />
            </LabeledInput>
            {headlineError ? <p className="text-xs text-status-error">{headlineError}</p> : null}
            <LabeledInput label="Accent line">
              <input
                value={draft.headlineAccent}
                onChange={(e) => setDraft({ ...draft, headlineAccent: e.target.value })}
                className={inputClass}
              />
            </LabeledInput>
            <LabeledInput label="Subline">
              <textarea
                value={draft.subline}
                rows={2}
                onChange={(e) => setDraft({ ...draft, subline: e.target.value })}
                className={inputClass}
              />
            </LabeledInput>
            <LabeledInput label="Image slot key" hint="e.g. heroRestaurant">
              <input
                value={draft.imageKey}
                onChange={(e) => setDraft({ ...draft, imageKey: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </LabeledInput>
            <div className="flex gap-2">
              <Button type="submit" size="sm" loading={createMutation.isPending}>
                Save slide
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setDraft(null);
                  setHeadlineError(null);
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        </SectionCard>
      ) : null}
      <MutationError error={busyError} />
      {drafts.isError ? <MutationError error={drafts.error} /> : null}
      {published.isError ? <MutationError error={published.error} /> : null}

      {drafts.isLoading || (draftSlides.length === 0 && published.isLoading) ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {[0, 1].map((i) => (
            <div key={i} className="h-72 animate-pulse rounded-xl bg-bg-secondary" />
          ))}
        </div>
      ) : empty && !draft ? (
        <p className="text-sm text-text-muted">No hero slides yet. Add a slide to start a draft.</p>
      ) : showingLive ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-text-secondary">These slides are live. Copy them into a draft to edit. The live site stays as it is until you publish.</p>
            <Button type="button" size="sm" loading={cloneMutation.isPending} onClick={() => cloneMutation.mutate()}>
              Edit a copy
            </Button>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {liveSlides.map((slide) => (
              <SectionCard key={String(slide.id)} title={`Live slide ${Number(slide.sortOrder) + 1}`}>
                <form className="space-y-3">
                  <SlideFields slide={slide} readOnly />
                </form>
              </SectionCard>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {draftSlides.map((slide) => {
            const saving = updateMutation.isPending && updateMutation.variables?.id === String(slide.id);
            return (
              <SectionCard key={String(slide.id)} title={`Slide ${Number(slide.sortOrder) + 1}`}>
                <form
                  className="space-y-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const fd = new FormData(e.currentTarget);
                    updateMutation.mutate({
                      id: String(slide.id),
                      body: {
                        headline: fd.get('headline'),
                        headlineAccent: fd.get('headlineAccent'),
                        subline: fd.get('subline'),
                        imageKey: fd.get('imageKey'),
                      },
                    });
                  }}
                >
                  <SlideFields slide={slide} />
                  <Button type="submit" size="sm" loading={saving}>
                    Save slide
                  </Button>
                </form>
              </SectionCard>
            );
          })}
        </div>
      )}
    </div>
  );
}
